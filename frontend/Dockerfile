# Build stage - using local node_modules to avoid Docker network issues
FROM node:20-alpine AS builder

WORKDIR /app

# Copy everything including pre-installed node_modules
COPY . .
ARG NEXT_PUBLIC_API_URL=http://localhost:3001
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}
RUN npm run build

# Production stage - using Node.js to serve
FROM node:20-alpine

WORKDIR /app

# Copy package files and install production dependencies
COPY --from=builder /app/package*.json ./
RUN npm ci --only=production

# Copy built application
COPY --from=builder /app/.next ./ .next
COPY --from=builder /app/public ./public
COPY --from=builder /app/next.config.ts ./ 
COPY --from=builder /app/node_modules ./node_modules

EXPOSE 3000

ENV NODE_ENV=production
ENV PORT=3000

CMD ["npm", "start"]
