using System.Net;
using System.Net.Mail;
using Microsoft.AspNetCore.Identity.UI.Services;

namespace tax_tracker_backend.Services
{
    public class SmtpEmailSender : IEmailSender
    {
        private readonly SmtpClient _client;
        private readonly string _from;

        public SmtpEmailSender(IConfiguration configuration)
        {
            // Host und andere Werte aus der Konfiguration holen
            string host = configuration["Smtp:Host"] ?? throw new InvalidOperationException("SMTP Host is not configured.");
            string portString = configuration["Smtp:Port"] ?? throw new InvalidOperationException("SMTP Port is not configured.");
            string username = configuration["Smtp:Username"] ?? throw new InvalidOperationException("SMTP Username is not configured.");
            string password = configuration["Smtp:Password"] ?? throw new InvalidOperationException("SMTP Password is not configured.");
            _from = configuration["Smtp:From"] ?? throw new InvalidOperationException("SMTP From address is not configured.");

            // Port konvertieren und sicherstellen, dass es eine gültige Zahl ist
            if (!int.TryParse(portString, out int port))
            {
                throw new InvalidOperationException("SMTP Port is not a valid number.");
            }

            // SmtpClient konfigurieren
            _client = new SmtpClient
            {
                Host = host,
                Port = port,
                EnableSsl = bool.Parse(configuration["Smtp:EnableSsl"] ?? "true"), // Standardwert true
                Credentials = new NetworkCredential(username, password)
            };
        }

        public async Task SendEmailAsync(string email, string subject, string htmlMessage)
        {
            var mailMessage = new MailMessage(from: _from, to: email, subject, htmlMessage);
            await _client.SendMailAsync(mailMessage);
        }
    }
}
