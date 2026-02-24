import nodemailer from "nodemailer";

export interface EmailProvider {
  send(params: { to: string; subject: string; text: string; html?: string }): Promise<{
    messageId?: string | null;
  }>;
}

type SmtpConfig = {
  host: string;
  port: number;
  user: string;
  pass: string;
};

type EmailConfig = {
  provider: "mock" | "smtp";
  from?: string;
  smtp?: SmtpConfig;
};

class MockEmailProvider implements EmailProvider {
  async send(params: { to: string; subject: string; text: string; html?: string }): Promise<{
    messageId?: string | null;
  }> {
    console.log(
      JSON.stringify({
        event: "email.send",
        provider: "mock"
      })
    );
    return { messageId: `mock-${Date.now()}` };
  }
}

class SmtpEmailProvider implements EmailProvider {
  private transporter: nodemailer.Transporter;
  private from: string;

  constructor(config: SmtpConfig, from: string) {
    this.transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.port === 465,
      auth: {
        user: config.user,
        pass: config.pass
      }
    });
    this.from = from;
  }

  async send(params: { to: string; subject: string; text: string; html?: string }): Promise<{
    messageId?: string | null;
  }> {
    const info = await this.transporter.sendMail({
      from: this.from,
      to: params.to,
      subject: params.subject,
      text: params.text,
      html: params.html
    });
    return { messageId: info.messageId ?? null };
  }
}

export function createEmailProvider(config: EmailConfig): EmailProvider {
  if (config.provider === "smtp") {
    if (!config.smtp || !config.from) {
      throw new Error("SMTP config and EMAIL_FROM are required when EMAIL_PROVIDER=smtp");
    }
    return new SmtpEmailProvider(config.smtp, config.from);
  }
  return new MockEmailProvider();
}
