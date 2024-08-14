FROM mcr.microsoft.com/devcontainers/dotnet:1-8.0-bookworm

# SEE DETAILS AT: https://github.com/devcontainers/templates/tree/main/src/dotnet-mssql
RUN su vscode -c "source /usr/local/share/nvm/nvm.sh && nvm install --lts && nvm use --lts && npm install -g typescript" 2>&1

# Disable git safe directory
RUN git config --global --add safe.directory '*'
