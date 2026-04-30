# Build stage
FROM node:20-alpine AS builder

WORKDIR /app/

# Copy everything
COPY . .

# Build TypeScript
RUN npm run build

# Generate Prisma client
RUN npx prisma generate

# Production stage
FROM node:20-alpine

WORKDIR /app/

# Copy package files and install production dependencies
COPY --from=builder /app/package*.json ./
RUN npm ci --only=production

# Copy compiled JavaScript
COPY --from=builder /app/dist ./dist

# Copy prisma schema and GENERATED client (from @prisma/client)
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/node_modules/@prisma/client /app/node_modules/@prisma/client

# Copy .prisma directory if it exists
COPY --from=builder /app/node_modules/.prisma /app/node_modules/.prisma

# Create non-root user
RUN addgroup -g 1001 -S nodejs && adduser -S nodejs -u 1001

# Change ownership
RUN chown -R nodejs:nodejs /app
USER nodejs

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3001/health', (r) => {process.exit(r.statusCode === 200 ? 0 : 1)})" || exit 1

CMD ["node", "dist/server.js"]
