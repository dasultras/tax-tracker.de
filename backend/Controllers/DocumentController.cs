using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using Minio.DataModel.Args;
using Minio;
using tax_tracker_backend.Models;
using Minio.DataModel;
using Minio.Exceptions;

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
            try
            {
                string[] fileNames = new string[files.Count];

                for (int i = 0; i < files.Count; i++)
                {
                    var file = files[i];
                    if (file.Length > 0)
                    {
                        // Generiere einen einzigartigen Dateinamen mit einer UUID
                        var fileName = $"{DateTime.UtcNow.Ticks}_{Path.GetFileName(file.FileName)}";
                        await using var stream = file.OpenReadStream();

                        // Upload to MinIO
                        await _minioClient.PutObjectAsync(new PutObjectArgs()
                            .WithBucket(_bucketName)
                            .WithObject(fileName)
                            .WithStreamData(stream)
                            .WithObjectSize(file.Length)
                            .WithContentType(file.ContentType));

                        fileNames[i] = fileName;
                    }
                }

                return Ok(new { message = "Files uploaded successfully", fileNames });
            }
            catch (Exception ex)
            {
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
