using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using Minio;
using Minio.DataModel.Args;
using Minio.Exceptions;
using tax_tracker_backend.Models;

namespace tax_tracker_backend.Controllers
{
    [Route("[controller]")]
    [ApiController]
    public class DocumentController : ControllerBase
    {
        private readonly IMinioClient _minioClient;
        private readonly string _bucketName;

        public DocumentController(IMinioClient minioClient, IOptions<MinioOptions> options)
        {
            _minioClient = minioClient;
            _bucketName = options.Value.BucketName;

            InitialiseBucket(_bucketName);
        }

        private async void InitialiseBucket(string bucketName)
        {
            try
            {
                // Make a bucket on the server, if not already present.
                var beArgs = new BucketExistsArgs()
                    .WithBucket(bucketName);
                bool found = await _minioClient.BucketExistsAsync(beArgs).ConfigureAwait(false);
                if (!found)
                {
                    var mbArgs = new MakeBucketArgs()
                        .WithBucket(bucketName);
                    await _minioClient.MakeBucketAsync(mbArgs).ConfigureAwait(false);
                }
            }
            catch (MinioException ex)
            {
                throw new MinioException($"Error at initialising Bucket {bucketName}", ex);
            }
        }

        [HttpPost]
        public async Task<IActionResult> UploadFiles(List<IFormFile> files)
        {
            // Liste zum Speichern der erfolgreich hochgeladenen Dateinamen
            var uploadedFileNames = new List<string>();

            try
            {
                foreach (var file in files)
                {
                    if (file.Length > 0)
                    {
                        // Generiere einen einzigartigen Dateinamen mit einem Zeitstempel
                        var fileName = $"{DateTime.UtcNow.Ticks}_{Path.GetFileName(file.FileName)}";
                        await using var stream = file.OpenReadStream();

                        // Upload to MinIO
                        await _minioClient.PutObjectAsync(new PutObjectArgs()
                            .WithBucket(_bucketName)
                            .WithObject(fileName)
                            .WithStreamData(stream)
                            .WithObjectSize(file.Length)
                            .WithContentType(file.ContentType));

                        // Speichere den Dateinamen in der Liste der hochgeladenen Dateien
                        uploadedFileNames.Add(fileName);
                    }
                    else
                    {
                        // Rollback: Lösche alle zuvor hochgeladenen Dateien
                        foreach (var uploadedFileName in uploadedFileNames)
                        {
                            await _minioClient.RemoveObjectAsync(new RemoveObjectArgs()
                                .WithBucket(_bucketName)
                                .WithObject(uploadedFileName));
                        }
                        // Rückgabe einer Fehlermeldung, da eine leere Datei gefunden wurde
                        return BadRequest(new { message = "Upload failed: One or more files are empty." });
                    }
                }

                return Ok(new { message = "Files uploaded successfully", fileNames = uploadedFileNames });
            }
            catch (Exception ex)
            {
                // Falls ein Fehler auftritt, versuche alle hochgeladenen Dateien zu löschen
                try
                {
                    foreach (var uploadedFileName in uploadedFileNames)
                    {
                        await _minioClient.RemoveObjectAsync(new RemoveObjectArgs()
                            .WithBucket(_bucketName)
                            .WithObject(uploadedFileName));
                    }
                }
                catch (Exception rollbackEx)
                {
                    // Hier könntest du Logging für Rollback-Fehler hinzufügen
                    Console.WriteLine($"Rollback failed: {rollbackEx.Message}");
                }
                return StatusCode(StatusCodes.Status500InternalServerError, new { message = ex.Message });
            }
        }

        [HttpGet("buckets")]
        public async Task<IActionResult> ListBuckets()
        {
            // List buckets that have read access.
            try
            {
                var list = await _minioClient.ListBucketsAsync();

                return Ok(list);
            }
            catch (Exception e)
            {
                Console.WriteLine("Error occurred: " + e);
                return StatusCode(StatusCodes.Status500InternalServerError, new { message = e.Message });
            }
        }
    }
}
