using System.Security.Claims;

namespace tax_tracker_backend.Extensions
{
    public static class ClaimsPrincipalExtensions
    {
        public static string? GetUserId(this ClaimsPrincipal principal)
        {
            if (principal == null)
                throw new ArgumentNullException(nameof(principal));

            // Hole den Benutzer-Identifikator aus dem ClaimsPrincipal-Objekt
            return principal.FindFirstValue(ClaimTypes.NameIdentifier);
        }
    }
}
