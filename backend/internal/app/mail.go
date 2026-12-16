package app

import (
	"crypto/tls"
	"fmt"
	"net"
	"net/smtp"
	"strings"
	"time"
)

// Mailer sends plain-text email over SMTP: Mailpit in development, your email provider in production
// (any SMTP service: Amazon SES, Postmark, Brevo, Mailgun, Google Workspace…).
// Port 465 uses TLS from the start; other ports upgrade with STARTTLS when the server offers it.
type Mailer struct {
	host       string
	port       int
	from       string
	user, pass string
}

func NewMailer(cfg Config) *Mailer {
	return &Mailer{host: cfg.SMTPHost, port: cfg.SMTPPort, from: cfg.MailFrom, user: cfg.SMTPUser, pass: cfg.SMTPPassword}
}

// Send delivers one email. html may be empty for plain text only; when set, the message carries both
// versions plus the Shaqah logo as an inline image (cid:logo), so it shows without loading remote images.
func (m *Mailer) Send(to, subject, text, html string) error {
	fromAddr := m.from
	if i := strings.Index(fromAddr, "<"); i >= 0 {
		fromAddr = strings.Trim(fromAddr[i:], "<>")
	}
	msg := buildMessage(m.from, to, subject, text, html, time.Now())
	addr := fmt.Sprintf("%s:%d", m.host, m.port)
	var auth smtp.Auth
	if m.user != "" {
		auth = smtp.PlainAuth("", m.user, m.pass, m.host)
	}
	if m.port != 465 {
		return smtp.SendMail(addr, auth, fromAddr, []string{to}, []byte(msg))
	}
	conn, err := tls.DialWithDialer(&net.Dialer{Timeout: 15 * time.Second}, "tcp", addr, &tls.Config{ServerName: m.host})
	if err != nil {
		return err
	}
	c, err := smtp.NewClient(conn, m.host)
	if err != nil {
		return err
	}
	defer c.Close()
	if auth != nil {
		if err := c.Auth(auth); err != nil {
			return err
		}
	}
	if err := c.Mail(fromAddr); err != nil {
		return err
	}
	if err := c.Rcpt(to); err != nil {
		return err
	}
	wc, err := c.Data()
	if err != nil {
		return err
	}
	if _, err := wc.Write([]byte(msg)); err != nil {
		return err
	}
	if err := wc.Close(); err != nil {
		return err
	}
	return c.Quit()
}
