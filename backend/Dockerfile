# See https://aka.ms/customizecontainer to learn how to customize your debug container and how Visual Studio uses this Dockerfile to build your images for faster debugging.

# See https://devblogs.microsoft.com/dotnet/improving-multiplatform-container-support/ for more information about .NET multi-platform build support.
FROM --platform=$BUILDPLATFORM mcr.microsoft.com/dotnet/aspnet:8.0 AS base
USER app
WORKDIR /app
EXPOSE 8080

FROM --platform=$BUILDPLATFORM mcr.microsoft.com/dotnet/sdk:8.0 AS build
ARG BUILD_CONFIGURATION=Release
ARG BUILDPLATFORM
ARG TARGETPLATFORM
WORKDIR /src
COPY ["tax-tracker-backend.csproj", "."]
RUN dotnet restore "./tax-tracker-backend.csproj"
COPY . .
WORKDIR "/src/."
RUN dotnet build "./tax-tracker-backend.csproj" -c $BUILD_CONFIGURATION -o /app/build

FROM build AS publish
ARG BUILD_CONFIGURATION=Release
RUN dotnet publish "./tax-tracker-backend.csproj" -c $BUILD_CONFIGURATION -o /app/publish -a $TARGETPLATFORM /p:UseAppHost=false

FROM base AS final
WORKDIR /app
COPY --from=publish /app/publish .
ENTRYPOINT ["dotnet", "tax-tracker-backend.dll"]
