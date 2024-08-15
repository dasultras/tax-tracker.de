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
            string host = configuration["SMTP:HOST"] ?? throw new InvalidOperationException("SMTP Host is not configured.");
            string portString = configuration["SMTP:PORT"] ?? throw new InvalidOperationException("SMTP Port is not configured.");
            string username = configuration["SMTP:USER"] ?? throw new InvalidOperationException("SMTP Username is not configured.");
            string password = configuration["SMTP:PASS"] ?? throw new InvalidOperationException("SMTP Password is not configured.");
            _from = configuration["SMTP:FROM"] ?? throw new InvalidOperationException("SMTP From address is not configured.");

            // Port konvertieren und sicherstellen, dass es eine gültige Zahl ist
            if (!int.TryParse(portString, out int port))
            {
                throw new InvalidOperationException("SMTP Port is not a valid number.");
            }

            // SmtpClient konfigurieren
            _client = new SmtpClient(host, port)
            {
                Credentials = new NetworkCredential(username, password),
                EnableSsl = bool.Parse(configuration["SMTP:SSL"] ?? "true"), // Standardwert true
                Timeout = 10000,
                UseDefaultCredentials = false,
                DeliveryMethod = SmtpDeliveryMethod.Network
            };
        }

        public async Task SendEmailAsync(string email, string subject, string htmlMessage)
        {
            var mailMessage = new MailMessage(from: _from, to: email, subject, htmlMessage);
            await _client.SendMailAsync(mailMessage);
        }
    }
}
