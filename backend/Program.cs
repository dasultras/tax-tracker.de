using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.UI.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Minio;
using tax_tracker_backend.Data;
using tax_tracker_backend.Models;
using tax_tracker_backend.Services;

var MyCorsPolicy = "_allowEveryOrigin";

var builder = WebApplication.CreateBuilder(args);

// Add Environment Variables to Configuration
builder.Configuration.AddEnvironmentVariables();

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

// Add Minio using the custom endpoint and configure additional settings for default MinioClient initialization (see https://min.io/docs/minio/linux/developers/dotnet/minio-dotnet.html#minio-client-example-for-asp-net)
builder.Services.Configure<MinioOptions>(options =>
{
    var config = builder.Configuration.GetSection("Minio");

    options.Endpoint = config["Endpoint"] ?? "localhost";
    options.Port = int.TryParse(config["Port"], out var portResult) ? portResult : 9000;
    options.WithSSL = bool.TryParse(config["WithSSL"] ?? config["with_ssl"], out var sslResult) ? sslResult : false;
    options.AccessKey = config["AccessKey"] ?? config["access_key"] ?? throw new InvalidOperationException("MinIO AccessKey is not configured.");
    options.SecretKey = config["SecretKey"] ?? config["secret_key"] ?? throw new InvalidOperationException("MinIO SecretKey is not configured.");
    options.BucketName = config["BucketName"] ?? config["bucket_name"] ?? "tax-tracker-documents";
});

builder.Services.AddSingleton<IMinioClient>(sp =>
{
    var options = sp.GetRequiredService<IOptions<MinioOptions>>().Value;

    return new MinioClient()
        .WithEndpoint(options.Endpoint, options.Port)
        .WithSSL(options.WithSSL)
        .WithCredentials(options.AccessKey, options.SecretKey)
        .Build();
});

// Add SMTP Service
if (builder.Configuration["SMTP_ENABLED"] == "true")
{
    builder.Services.AddSingleton<IEmailSender, SmtpEmailSender>();
}

// Konfiguriere Identity Services
builder.Services.AddAuthentication();

builder.Services.AddIdentityApiEndpoints<IdentityUser>()
    .AddRoles<IdentityRole>()
    .AddEntityFrameworkStores<AuthDbContext>();

builder.Services.Configure<IdentityOptions>(options =>
{
    // Password settings.
    options.Password.RequiredLength = 8;
});

builder.Services.AddControllers();
// Learn more about configuring Swagger/OpenAPI at https://aka.ms/aspnetcore/swashbuckle
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

var app = builder.Build();

// Automatische Anwendung von Datenbankmigrationen
using (var scope = app.Services.CreateScope())
{
    var dbContext = scope.ServiceProvider.GetRequiredService<AuthDbContext>();
    dbContext.Database.Migrate();
}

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
