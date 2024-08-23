namespace tax_tracker_backend.Models
{
    public class MinioOptions
    {
        public required string Endpoint { get; set; } 
        public required int Port { get; set; } 
        public required bool WithSSL { get; set; }
        public required string AccessKey { get; set; }
        public required string SecretKey { get; set; }
        public required string BucketName { get; set; }
    }
}
