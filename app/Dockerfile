FROM node AS builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN ["npx", "expo", "export", "--platform", "web"]

FROM nginx AS production

COPY --from=builder /app/dist /usr/share/nginx/html

# Copy Nginx configuration file template
COPY nginx/nginx.conf /etc/nginx/nginx.conf
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template

ENV TZ=Europe/Berlin
ENV EXPO_PUBLIC_API_URL=http://pc.lokal:5000

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
