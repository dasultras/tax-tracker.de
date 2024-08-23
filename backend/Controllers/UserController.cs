using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using tax_tracker_backend.Extensions;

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
            var userId = User.GetUserId();

            if (userId == null)
            {
                return Unauthorized();
            }

            // Retrieve the user from the database
            var user = await _userManager.FindByIdAsync(userId);

            if (user == null)
            {
                return NotFound("User not found.");
            }

            // Remove critical values
            user.PasswordHash = null;
            user.SecurityStamp = null;
            user.ConcurrencyStamp = null;
            user.AccessFailedCount = 0;

            return Ok(user);
        }

        // GET: user/roles
        [HttpGet("roles")]
        public async Task<IActionResult> GetCurrentUserRoles()
        {
            var userId = User.GetUserId();

            if (userId == null)
            {
                return Unauthorized();
            }

            var user = await _userManager.FindByIdAsync(userId);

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
