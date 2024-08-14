using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.UI.Services;
using Microsoft.EntityFrameworkCore;
using tax_tracker_backend.Data;
using tax_tracker_backend.Services;

var MyCorsPolicy = "_allowEveryOrigin";

var builder = WebApplication.CreateBuilder(args);

// Add Environment Variables to Configuration
builder.Configuration.AddEnvironmentVariables();

foreach (var kvp in builder.Configuration.AsEnumerable())
{
    Console.WriteLine($"{kvp.Key}: {kvp.Value}");
}

// Add services to the container.

// Configure CORS
builder.Services.AddCors(options =>
{
    options.AddPolicy(name: MyCorsPolicy,
                      policy =>
                      {
                          policy.AllowAnyOrigin().AllowAnyHeader().WithMethods("GET", "POST", "DELETE", "PATCH");
                      });
});

// Add SQL Server
builder.Services.AddDbContext<AuthDbContext>(options =>
    options.UseNpgsql(builder.Configuration.GetConnectionString("DbConnection"))
);

// Add SMTP Service
if (builder.Configuration["Smtp:Enabled"] == "true")
{
    builder.Services.AddSingleton<IEmailSender, SmtpEmailSender>();
}

// Konfiguriere Identity Services
builder.Services.AddAuthentication();

builder.Services.AddIdentityApiEndpoints<IdentityUser>()
    .AddEntityFrameworkStores<AuthDbContext>();

builder.Services.AddAuthorization();

builder.Services.AddControllers();
// Learn more about configuring Swagger/OpenAPI at https://aka.ms/aspnetcore/swashbuckle
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

var app = builder.Build();

app.MapIdentityApi<IdentityUser>();

// Configure the HTTP request pipeline.
if (app.Environment.IsDevelopment())
{
    // use CORS Policy
    app.UseCors(MyCorsPolicy);

    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

app.Run();
