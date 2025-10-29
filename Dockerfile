# Node.js container for Ahora-en-IDIS
FROM node:20-alpine

WORKDIR /app

# Install only production dependencies
COPY package*.json ./
RUN npm install --omit=dev

# Copy the rest of the app
COPY . .

# Cloud Run expects the service to listen on $PORT
ENV PORT=8080
EXPOSE 8080

CMD ["npm", "start"]
