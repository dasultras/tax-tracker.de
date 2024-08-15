using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Linq;
using System.Threading.Tasks;

namespace YourNamespace.Controllers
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

        // PATCH: user
        [HttpPatch]
        public async Task<IActionResult> UpdateUserInfo([FromBody] UpdateUserInfoModel model)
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

            /* Update user properties */
            bool userNameUpdated = false;
            bool emailUpdated = false;
            bool phoneNumberUpdated = false;

            // Update user properties
            if (!string.IsNullOrEmpty(model.UserName) && model.UserName != user.UserName)
            {
                user.UserName = model.UserName;
                userNameUpdated = true;
            }
            if (!string.IsNullOrEmpty(model.Email) && model.Email != user.Email)
            {
                user.Email = model.Email;
                user.EmailConfirmed = false; // Email muss erneut bestätigt werden
                emailUpdated = true;
            }
            if (!string.IsNullOrEmpty(model.PhoneNumber) && model.PhoneNumber != user.PhoneNumber)
            {
                user.PhoneNumber = model.PhoneNumber;
                user.PhoneNumberConfirmed = false; // Telefonnummer muss erneut bestätigt werden
                phoneNumberUpdated = true;
            }

            // Update the user in the database
            if (userNameUpdated || emailUpdated || phoneNumberUpdated)
            {
                var result = await _userManager.UpdateAsync(user);

                if (result.Succeeded)
                {
                    return Ok(user); // Success with no content
                }

                // If the update fails, return the errors
                return BadRequest(result.Errors);
            }
            else return StatusCode(304); // No changes were made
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
