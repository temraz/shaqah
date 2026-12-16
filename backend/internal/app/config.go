package app

import (
	"os"
	"strconv"
)

// Config comes from environment variables (see .env.example). Same names as Shattab's backend,
// so the production email server (SMTP_*) and S3 settings carry over.
type Config struct {
	Addr         string
	DatabaseURL  string
	JWTSecret    string
	PublicURL    string // base URL of the site, used for links in emails
	UploadDir    string // local disk, when S3Bucket is empty
	S3Bucket     string // production: uploads go to this bucket (Shaqah's own bucket in Shattab's AWS account)
	S3Region     string
	SMTPHost     string
	SMTPPort     int
	SMTPUser     string
	SMTPPassword string
	MailFrom     string
	TrustProxy   bool
	DevMode      bool // returns sign-in codes in API responses for local testing
	SeedDemoData bool
	RemindersOn  bool // daily rent/lease reminder job
}

func env(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

func LoadConfig() Config {
	port, _ := strconv.Atoi(env("SMTP_PORT", "1025"))
	return Config{
		Addr:         env("ADDR", ":8080"),
		DatabaseURL:  env("DATABASE_URL", "postgres://shaqah:shaqah@localhost:5434/shaqah?sslmode=disable"),
		JWTSecret:    env("JWT_SECRET", "dev-secret-change-me"),
		PublicURL:    env("PUBLIC_URL", "http://localhost:3100"),
		UploadDir:    env("UPLOAD_DIR", "./uploads"),
		S3Bucket:     env("S3_BUCKET", ""),
		S3Region:     env("S3_REGION", env("AWS_REGION", "eu-central-1")),
		SMTPHost:     env("SMTP_HOST", "localhost"),
		SMTPPort:     port,
		SMTPUser:     env("SMTP_USER", ""),
		SMTPPassword: env("SMTP_PASSWORD", ""),
		MailFrom:     env("MAIL_FROM", "Shaqah <no-reply@shaqah.local>"),
		TrustProxy:   env("TRUST_PROXY", "false") == "true",
		DevMode:      env("DEV_MODE", "true") == "true",
		SeedDemoData: env("SEED_DEMO_DATA", "true") == "true",
		RemindersOn:  env("REMINDERS", "true") == "true",
	}
}
