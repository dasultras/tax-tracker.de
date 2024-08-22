using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;

namespace tax_tracker_backend.Controllers
{
    [ApiController]
    [Route("[controller]")]
    [Authorize]
    public class UserController : ControllerBase
    {
        private readonly UserManager<IdentityUser> _userManager;

        public UserController(UserManager<IdentityUser> userManager)
        {
            _userManager = userManager;
        }

        // GET: user
        [HttpGet]
        public async Task<IActionResult> GetCurrentUserInfo()
        {
            // Get the current user's ID from the authentication token
            var userId = User?.Identity?.Name;

            if (userId == null)
            {
                return Unauthorized();
            }

            // Retrieve the user from the database
            var user = await _userManager.Users
                .Where(u => u.UserName == userId)
                .Select(u => new
                {
                    u.Id,
                    u.UserName,
                    u.Email,
                    u.PhoneNumber,
                    u.EmailConfirmed,
                    u.PhoneNumberConfirmed,
                    u.TwoFactorEnabled,
                    u.LockoutEnd,
                    u.AccessFailedCount,
                    u.LockoutEnabled,
                    u.ConcurrencyStamp,
                    u.SecurityStamp
                })
                .FirstOrDefaultAsync();

            if (user == null)
            {
                return NotFound("User not found.");
            }

            return Ok(user);
        }

        // GET: user/roles
        [HttpGet("roles")]
        public async Task<IActionResult> GetCurrentUserRoles()
        {
            var userId = User?.Identity?.Name;

            if (userId == null)
            {
                return Unauthorized();
            }

            var user = await _userManager.FindByNameAsync(userId);

            if (user == null)
            {
                return NotFound("User not found.");
            }

            var roles = await _userManager.GetRolesAsync(user);

            return Ok(roles);
        }
    }
}

public class UpdateUserInfoModel
{
    public string? UserName { get; set; }
    public string? Email { get; set; }
    public string? PhoneNumber { get; set; }
}
