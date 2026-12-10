import swaggerJsdoc from 'swagger-jsdoc';

export const swaggerSpec = swaggerJsdoc({
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'EcoTrace AI API',
      version: '1.0.0',
      description:
        'AI-Powered Plastic Waste Tracking and Recycling Management Platform REST API',
    },
    servers: [
      {
        url: '/api/v1',
        description: 'EcoTrace AI API v1',
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
    },
    security: [{ bearerAuth: [] }],
  },
  apis: ['./src/modules/**/*.ts', './src/routes/*.ts'],
});
