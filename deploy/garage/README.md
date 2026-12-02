# Garage

The `garage-init` service runs [init.sh](init.sh) once Garage is healthy and before `api` starts. It is idempotent:
it assigns the single-node layout, imports the access key, creates `S3_BUCKET`, and grants the key read/write access.

Use the [self-hosting configuration](../../docs/Self-Hosting.md#konfiguration) for production.
The [development stack](../../CONTRIBUTING.md#starten) uses the checked-in [credentials](../../dev/garage.env) and binds the
S3 endpoint to loopback.
