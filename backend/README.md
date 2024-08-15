# Backend

## Getting Started

Start Project

```bash
dotnet watch run
```

## Created EntityFramework Databases

Execute in Package-Manager Console:

Add Migration:

```pmc
Add-Migration Initial
```

```bash
dotnet ef migrations add Initial
```

Remove All Migrations:

```pmc
Remove-Migration
```

```bash
dotnet ef migrations remove
```

The following updates your database to the latest migration:

```pmc
update-database
```

```bash
dotnet ef database update
```
