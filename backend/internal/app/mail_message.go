package app

import (
	"bytes"
	"crypto/rand"
	_ "embed"
	"encoding/base64"
	"encoding/hex"
	"html/template"
	"mime"
	"strings"
	"time"
)

//go:embed mailassets/logo.png
var mailLogo []byte

// buildMessage writes a MIME email. With html it is multipart/related: a multipart/alternative
// (plain text, then HTML) and the logo referenced from the HTML as cid:logo.
func buildMessage(from, to, subject, text, html string, now time.Time) string {
	var b strings.Builder
	hdr := func(k, v string) { b.WriteString(k + ": " + v + "\r\n") }
	hdr("From", encodeFrom(from))
	hdr("To", to)
	hdr("Subject", mime.BEncoding.Encode("UTF-8", subject))
	hdr("Date", now.Format(time.RFC1123Z))
	hdr("MIME-Version", "1.0")
	if html == "" {
		hdr("Content-Type", "text/plain; charset=UTF-8")
		hdr("Content-Transfer-Encoding", "base64")
		b.WriteString("\r\n" + wrap64([]byte(text)))
		return b.String()
	}
	rel, alt := boundary(), boundary()
	hdr("Content-Type", `multipart/related; type="multipart/alternative"; boundary="`+rel+`"`)
	b.WriteString("\r\n--" + rel + "\r\n")
	b.WriteString(`Content-Type: multipart/alternative; boundary="` + alt + `"` + "\r\n\r\n")
	for _, p := range []struct{ typ, body string }{{"text/plain", text}, {"text/html", html}} {
		b.WriteString("--" + alt + "\r\nContent-Type: " + p.typ + "; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n")
		b.WriteString(wrap64([]byte(p.body)))
	}
	b.WriteString("--" + alt + "--\r\n")
	b.WriteString("\r\n--" + rel + "\r\n")
	b.WriteString("Content-Type: image/png; name=\"shaqah.png\"\r\nContent-Transfer-Encoding: base64\r\n" +
		"Content-ID: <logo>\r\nContent-Disposition: inline; filename=\"shaqah.png\"\r\n\r\n")
	b.WriteString(wrap64(mailLogo))
	b.WriteString("--" + rel + "--\r\n")
	return b.String()
}

// encodeFrom keeps "Name <addr>" valid when the name isn't plain ASCII.
func encodeFrom(from string) string {
	i := strings.Index(from, "<")
	if i < 0 {
		return from
	}
	return mime.QEncoding.Encode("UTF-8", strings.TrimSpace(from[:i])) + " " + from[i:]
}

func boundary() string {
	b := make([]byte, 12)
	_, _ = rand.Read(b)
	return "shaqah-" + hex.EncodeToString(b)
}

func wrap64(p []byte) string {
	s := base64.StdEncoding.EncodeToString(p)
	var b strings.Builder
	for len(s) > 76 {
		b.WriteString(s[:76] + "\r\n")
		s = s[76:]
	}
	b.WriteString(s + "\r\n")
	return b.String()
}

// Emails use Shattab's design: logo on light teal, title, text, then English, in a white rounded card.
// Table layout and inline styles, because that is what email apps render reliably.

var codeEmailTmpl = template.Must(template.New("code").Parse(`<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><title>شقة</title></head>
<body style="margin:0;padding:0;background:#F0F0F0;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">كود الدخول {{.Code}} · Your code {{.Code}}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F0F0F0;">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#FFFFFF;border-radius:20px;overflow:hidden;border:1px solid #E6E6E6;">
  <tr><td align="center" style="background:#E2EEF2;padding:28px 24px 24px;">
    <img src="cid:logo" width="140" alt="شقة Shaqah" style="display:block;border:0;width:140px;height:auto;">
  </td></tr>
  <tr><td dir="rtl" align="right" style="padding:32px 32px 0;font-family:Tahoma,'Segoe UI',Arial,sans-serif;text-align:right;">
    <div style="font-size:22px;font-weight:bold;color:#1A1C1F;line-height:1.5;">كود تسجيل الدخول</div>
    <div style="font-size:16px;color:#50555B;line-height:1.8;padding-top:6px;">أدخل هذا الكود في منصة شقة لتسجيل الدخول.</div>
  </td></tr>
  <tr><td align="center" style="padding:24px 32px;">
    <table role="presentation" cellpadding="0" cellspacing="0" style="background:#E2EEF2;border-radius:14px;border:1px dashed #9FC0CC;">
      <tr><td dir="ltr" style="padding:16px 36px;font-family:'SF Mono',Menlo,Consolas,'Courier New',monospace;font-size:40px;font-weight:bold;letter-spacing:10px;color:#1F4E60;text-align:center;"><span style="-webkit-user-select:all;user-select:all;">{{.Code}}</span></td></tr>
    </table>
    <div style="font-family:Tahoma,'Segoe UI',Arial,sans-serif;font-size:13px;color:#50555B;padding-top:12px;line-height:1.6;">
      <span dir="rtl">اضغط مطولًا على الكود لنسخه · ينتهي خلال ١٠ دقائق</span><br>
      <span dir="ltr">Press and hold the code to copy it · Expires in 10 minutes</span>
    </div>
  </td></tr>
  <tr><td style="padding:0 32px;"><div style="border-top:1px solid #E6E6E6;font-size:0;line-height:0;">&nbsp;</div></td></tr>
  <tr><td dir="ltr" align="left" style="padding:24px 32px 0;font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;text-align:left;">
    <div style="font-size:18px;font-weight:bold;color:#1A1C1F;line-height:1.4;">Your sign-in code</div>
    <div style="font-size:15px;color:#50555B;line-height:1.6;padding-top:4px;">Enter the code above in Shaqah to sign in.</div>
  </td></tr>
  <tr><td style="padding:28px 32px 32px;">
    <div dir="rtl" style="font-family:Tahoma,'Segoe UI',Arial,sans-serif;font-size:12px;color:#6B7178;line-height:1.7;text-align:right;">إذا لم تطلب هذا الكود، تجاهل هذه الرسالة؛ حسابك في أمان.</div>
    <div dir="ltr" style="font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;font-size:12px;color:#6B7178;line-height:1.6;text-align:left;padding-top:4px;">If you didn't ask for this code, ignore this email; your account is safe.</div>
  </td></tr>
</table>
<div style="font-family:Tahoma,Arial,sans-serif;font-size:12px;color:#8A8F95;padding-top:16px;">شقة · Shaqah</div>
</td></tr></table>
</body></html>`))

func codeEmail(code string) (subject, text, html string) {
	subject = "كود الدخول إلى شقة: " + code + " · Your Shaqah code"
	text = "كود الدخول إلى شقة: " + code + "\nينتهي خلال 10 دقائق. إذا لم تطلب هذا الكود، تجاهل هذه الرسالة.\n\n" +
		"Your Shaqah sign-in code is " + code + "\nIt expires in 10 minutes. If you didn't ask for it, you can ignore this email.\n"
	var b bytes.Buffer
	_ = codeEmailTmpl.Execute(&b, struct{ Code string }{code})
	return subject, text, b.String()
}

// The notification email: same card, a title and line in Arabic, then English, and a button to open Shaqah.
var noticeEmailTmpl = template.Must(template.New("notice").Parse(`<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><title>شقة</title></head>
<body style="margin:0;padding:0;background:#F0F0F0;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">{{.TitleAr}} · {{.TitleEn}}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F0F0F0;">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#FFFFFF;border-radius:20px;overflow:hidden;border:1px solid #E6E6E6;">
  <tr><td align="center" style="background:#E2EEF2;padding:28px 24px 24px;">
    <img src="cid:logo" width="140" alt="شقة Shaqah" style="display:block;border:0;width:140px;height:auto;">
  </td></tr>
  <tr><td dir="rtl" align="right" style="padding:32px 32px 0;font-family:Tahoma,'Segoe UI',Arial,sans-serif;text-align:right;">
    <div style="font-size:22px;font-weight:bold;color:#1A1C1F;line-height:1.5;">{{.TitleAr}}</div>
    {{if .BodyAr}}<div style="font-size:16px;color:#50555B;line-height:1.8;padding-top:6px;">{{.BodyAr}}</div>{{end}}
  </td></tr>
  {{if .Link}}<tr><td align="center" style="padding:24px 32px;">
    <a href="{{.Link}}" style="display:inline-block;background:#2D6F87;color:#FFFFFF;text-decoration:none;font-family:Tahoma,'Segoe UI',Arial,sans-serif;font-size:16px;font-weight:bold;padding:14px 32px;border-radius:10px;">افتح شقة · Open Shaqah</a>
  </td></tr>{{end}}
  <tr><td style="padding:0 32px;"><div style="border-top:1px solid #E6E6E6;font-size:0;line-height:0;">&nbsp;</div></td></tr>
  <tr><td dir="ltr" align="left" style="padding:24px 32px 32px;font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;text-align:left;">
    <div style="font-size:18px;font-weight:bold;color:#1A1C1F;line-height:1.4;">{{.TitleEn}}</div>
    {{if .BodyEn}}<div style="font-size:15px;color:#50555B;line-height:1.6;padding-top:4px;">{{.BodyEn}}</div>{{end}}
  </td></tr>
</table>
<div style="font-family:Tahoma,Arial,sans-serif;font-size:12px;color:#8A8F95;padding-top:16px;">شقة · Shaqah</div>
</td></tr></table>
</body></html>`))

func noticeEmail(titleAr, bodyAr, titleEn, bodyEn, link string) (subject, text, html string) {
	subject = titleAr + " · " + titleEn
	text = titleAr + "\n" + bodyAr + "\n\n" + titleEn + "\n" + bodyEn + "\n"
	if link != "" {
		text += "\n" + link + "\n"
	}
	var b bytes.Buffer
	_ = noticeEmailTmpl.Execute(&b, map[string]string{"TitleAr": titleAr, "BodyAr": bodyAr, "TitleEn": titleEn, "BodyEn": bodyEn, "Link": link})
	return subject, text, b.String()
}
