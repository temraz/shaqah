package app

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

// Uploaded files (photos, videos, PDFs). The database keeps "/uploads/<name>" paths either way; in
// production the files live in S3 (S3_BUCKET set) and CloudFront serves /uploads/* straight from the
// bucket. Without S3_BUCKET they go to UPLOAD_DIR on disk (local development).
type fileStore interface {
	Put(ctx context.Context, name string, body io.Reader, size int64) error
	Delete(ctx context.Context, name string)
	// Serve answers GET /uploads/<name>.
	Serve(w http.ResponseWriter, r *http.Request, name string)
}

func newFileStore(cfg Config) fileStore {
	if cfg.S3Bucket != "" {
		return &s3Store{bucket: cfg.S3Bucket, region: cfg.S3Region, prefix: "uploads/", http: &http.Client{Timeout: 10 * time.Minute}}
	}
	return localStore{dir: cfg.UploadDir}
}

// uploadName is the file name inside "/uploads/...", or "" for anything that isn't one of our uploads.
func uploadName(path string) string {
	name := strings.TrimPrefix(path, "/uploads/")
	if name == path || name == "" || strings.ContainsAny(name, `/\`) || strings.HasPrefix(name, ".") {
		return ""
	}
	return name
}

func contentType(name string) string {
	if t := mime.TypeByExtension(strings.ToLower(filepath.Ext(name))); t != "" {
		return t
	}
	return "application/octet-stream"
}

// --- disk ---

type localStore struct{ dir string }

func (l localStore) Put(_ context.Context, name string, body io.Reader, _ int64) error {
	if err := os.MkdirAll(l.dir, 0o755); err != nil {
		return err
	}
	out, err := os.Create(filepath.Join(l.dir, name))
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, body); err != nil {
		out.Close()
		return fmt.Errorf("save upload: %w", err)
	}
	return out.Close()
}

func (l localStore) Delete(_ context.Context, name string) { _ = os.Remove(filepath.Join(l.dir, name)) }

func (l localStore) Serve(w http.ResponseWriter, r *http.Request, name string) {
	http.ServeFile(w, r, filepath.Join(l.dir, name))
}

// --- S3 ---

// s3Store talks to S3's REST API with Signature V4. Credentials come from AWS_ACCESS_KEY_ID /
// AWS_SECRET_ACCESS_KEY (/ AWS_SESSION_TOKEN), or else from the EC2 instance's IAM role.
type s3Store struct {
	bucket, region, prefix string
	http                   *http.Client

	mu    sync.Mutex
	creds awsCreds
}

type awsCreds struct {
	id, secret, token string
	expires           time.Time // zero = doesn't expire
}

func (s *s3Store) Put(ctx context.Context, name string, body io.Reader, size int64) error {
	h := http.Header{}
	h.Set("Content-Type", contentType(name))
	h.Set("Cache-Control", "public, max-age=31536000, immutable") // names are random and never reused
	resp, err := s.do(ctx, "PUT", name, body, size, h)
	if err != nil {
		return fmt.Errorf("save upload: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		msg, _ := io.ReadAll(io.LimitReader(resp.Body, 500))
		return fmt.Errorf("save upload: s3 %d: %s", resp.StatusCode, msg)
	}
	return nil
}

func (s *s3Store) Delete(ctx context.Context, name string) {
	if resp, err := s.do(ctx, "DELETE", name, nil, 0, nil); err == nil {
		resp.Body.Close()
	}
}

// Serve streams the file from S3. CloudFront normally serves /uploads/* from the bucket itself; this
// covers requests that reach the API directly.
func (s *s3Store) Serve(w http.ResponseWriter, r *http.Request, name string) {
	h := http.Header{}
	if rg := r.Header.Get("Range"); rg != "" {
		h.Set("Range", rg)
	}
	resp, err := s.do(r.Context(), "GET", name, nil, 0, h)
	if err != nil {
		http.Error(w, "file unavailable", http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()
	if resp.StatusCode == 403 || resp.StatusCode == 404 { // S3 says 403 for missing keys without ListBucket
		http.NotFound(w, r)
		return
	}
	for _, k := range []string{"Content-Type", "Content-Length", "Content-Range", "Accept-Ranges", "ETag", "Last-Modified", "Cache-Control"} {
		if v := resp.Header.Get(k); v != "" {
			w.Header().Set(k, v)
		}
	}
	w.WriteHeader(resp.StatusCode)
	_, _ = io.Copy(w, resp.Body)
}

func (s *s3Store) do(ctx context.Context, method, name string, body io.Reader, size int64, extra http.Header) (*http.Response, error) {
	c, err := s.credentials(ctx)
	if err != nil {
		return nil, err
	}
	host := s.bucket + ".s3." + s.region + ".amazonaws.com"
	path := "/" + s.prefix + name // names are hex + extension: nothing to escape
	req, err := http.NewRequestWithContext(ctx, method, "https://"+host+path, body)
	if err != nil {
		return nil, err
	}
	if body != nil {
		req.ContentLength = size
	}
	for k, v := range extra {
		req.Header[k] = v
	}
	signV4(req, c, s.region, "s3", time.Now())
	return s.http.Do(req)
}

// signV4 adds AWS Signature V4 headers. The payload isn't hashed (UNSIGNED-PAYLOAD, fine over HTTPS),
// so large videos stream straight through.
func signV4(req *http.Request, c awsCreds, region, service string, now time.Time) {
	t := now.UTC()
	amzDate, day := t.Format("20060102T150405Z"), t.Format("20060102")
	req.Header.Set("X-Amz-Date", amzDate)
	req.Header.Set("X-Amz-Content-Sha256", "UNSIGNED-PAYLOAD")
	if c.token != "" {
		req.Header.Set("X-Amz-Security-Token", c.token)
	}
	signed := map[string]string{"host": req.URL.Host}
	for k, v := range req.Header {
		if lk := strings.ToLower(k); strings.HasPrefix(lk, "x-amz-") {
			signed[lk] = strings.TrimSpace(v[0])
		}
	}
	keys := make([]string, 0, len(signed))
	for k := range signed {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	var canonHeaders strings.Builder
	for _, k := range keys {
		canonHeaders.WriteString(k + ":" + signed[k] + "\n")
	}
	signedHeaders := strings.Join(keys, ";")
	canonical := strings.Join([]string{req.Method, req.URL.EscapedPath(), req.URL.RawQuery, canonHeaders.String(), signedHeaders, "UNSIGNED-PAYLOAD"}, "\n")
	scope := day + "/" + region + "/" + service + "/aws4_request"
	sum := sha256.Sum256([]byte(canonical))
	toSign := "AWS4-HMAC-SHA256\n" + amzDate + "\n" + scope + "\n" + hex.EncodeToString(sum[:])
	mac := func(key []byte, data string) []byte {
		h := hmac.New(sha256.New, key)
		h.Write([]byte(data))
		return h.Sum(nil)
	}
	k := mac(mac(mac(mac([]byte("AWS4"+c.secret), day), region), service), "aws4_request")
	req.Header.Set("Authorization", fmt.Sprintf("AWS4-HMAC-SHA256 Credential=%s/%s, SignedHeaders=%s, Signature=%s",
		c.id, scope, signedHeaders, hex.EncodeToString(mac(k, toSign))))
}

func (s *s3Store) credentials(ctx context.Context) (awsCreds, error) {
	if id, secret := os.Getenv("AWS_ACCESS_KEY_ID"), os.Getenv("AWS_SECRET_ACCESS_KEY"); id != "" && secret != "" {
		return awsCreds{id: id, secret: secret, token: os.Getenv("AWS_SESSION_TOKEN")}, nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.creds.id != "" && time.Until(s.creds.expires) > 5*time.Minute {
		return s.creds, nil
	}
	c, err := instanceRoleCreds(ctx, s.http)
	if err != nil {
		return awsCreds{}, fmt.Errorf("s3 credentials: %w", err)
	}
	s.creds = c
	return c, nil
}

// instanceRoleCreds reads the EC2 instance role's temporary keys from the metadata service (IMDSv2).
func instanceRoleCreds(ctx context.Context, client *http.Client) (awsCreds, error) {
	const base = "http://169.254.169.254/latest"
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	get := func(method, url string, h map[string]string) (string, error) {
		req, err := http.NewRequestWithContext(ctx, method, url, nil)
		if err != nil {
			return "", err
		}
		for k, v := range h {
			req.Header.Set(k, v)
		}
		resp, err := client.Do(req)
		if err != nil {
			return "", err
		}
		defer resp.Body.Close()
		b, _ := io.ReadAll(io.LimitReader(resp.Body, 16<<10))
		if resp.StatusCode != 200 {
			return "", fmt.Errorf("metadata %s: %d", url, resp.StatusCode)
		}
		return strings.TrimSpace(string(b)), nil
	}
	tok, err := get("PUT", base+"/api/token", map[string]string{"X-aws-ec2-metadata-token-ttl-seconds": "21600"})
	if err != nil {
		return awsCreds{}, err
	}
	h := map[string]string{"X-aws-ec2-metadata-token": tok}
	role, err := get("GET", base+"/meta-data/iam/security-credentials/", h)
	if err != nil {
		return awsCreds{}, err
	}
	role, _, _ = strings.Cut(role, "\n")
	body, err := get("GET", base+"/meta-data/iam/security-credentials/"+role, h)
	if err != nil {
		return awsCreds{}, err
	}
	var v struct {
		AccessKeyId, SecretAccessKey, Token string
		Expiration                          time.Time
	}
	if err := json.Unmarshal([]byte(body), &v); err != nil {
		return awsCreds{}, err
	}
	return awsCreds{id: v.AccessKeyId, secret: v.SecretAccessKey, token: v.Token, expires: v.Expiration}, nil
}
