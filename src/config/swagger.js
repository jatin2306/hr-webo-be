const path = require('path');
const swaggerJsdoc = require('swagger-jsdoc');
const env = require('./env');

/** Normalize globs so swagger-jsdoc works on Windows. */
const toPosixGlob = (...segments) =>
  path.join(__dirname, ...segments).replace(/\\/g, '/');

const swaggerDefinition = {
  openapi: '3.0.3',
  info: {
    title: 'Webologyx API',
    version: '1.0.0',
    description: `
Backend API for **Webologyx Technologies** – Email & Recruitment Management Dashboard.

## Try APIs from this page

1. Expand an endpoint → click **Try it out**.
2. For login, keep the prefilled email/password (or edit them) → **Execute**.
3. Copy \`data.accessToken\` from the response.
4. Click **Authorize** (top right) → paste the token only (no \`Bearer \` prefix) → **Authorize** → **Close**.
5. Call protected endpoints like \`GET /api/auth/me\` and \`POST /api/auth/logout\` — the token is sent automatically.

**Gmail connect:** Authorize → \`GET /api/gmail/connect\` → open \`authorizationUrl\` in a browser → Google redirects to callback.

**Email sync:** After connecting Gmail, call \`POST /api/emails/sync\`, then \`GET /api/emails\` / \`GET /api/emails/sync-status\`.

**Seeded admin (local):** \`admin@webo.com\` / \`123@Webo#\`

🔒 Lock icon = authentication required.
    `.trim(),
    contact: {
      name: 'Webologyx Technologies',
    },
  },
  servers: [
    {
      url: '/',
      description: 'Current server (use this for Try it out)',
    },
    {
      url: `http://localhost:${env.port}`,
      description: `Local development (port ${env.port})`,
    },
  ],
  tags: [
    {
      name: 'Health',
      description: 'Service health checks (public)',
    },
    {
      name: 'Authentication',
      description: 'Admin login, logout, and current user',
    },
    {
      name: 'Gmail',
      description:
        'Google OAuth 2.0 Gmail account connection (read-only). Tokens are never returned in responses.',
    },
    {
      name: 'Emails',
      description:
        'Gmail email fetching, attachments, and background synchronization',
    },
    {
      name: 'Candidates',
      description:
        'Resume parsing and candidate records (rule-based extraction, no AI)',
    },
    {
      name: 'Resumes',
      description: 'Stored resume files and downloads',
    },
    {
      name: 'Public',
      description:
        'Unauthenticated company-website endpoints (job applications and contact inquiries). Rate-limited with spam honeypot fields.',
    },
    {
      name: 'Contact Inquiries',
      description:
        'Website contact-form submissions stored for the HR dashboard',
    },
    {
      name: 'Sync Logs',
      description: 'Hourly email and resume sync run history',
    },
    {
      name: 'Jobs',
      description: 'Career job postings managed from the HR dashboard',
    },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description:
          'Paste the JWT from login (`data.accessToken`) only. Do not type the word Bearer — Swagger adds it.',
      },
    },
    schemas: {
      Admin: {
        type: 'object',
        properties: {
          _id: {
            type: 'string',
            example: '65f1a2b3c4d5e6f7a8b9c0d1',
          },
          name: {
            type: 'string',
            example: 'Super Admin',
          },
          email: {
            type: 'string',
            format: 'email',
            example: 'admin@webo.com',
          },
          isActive: {
            type: 'boolean',
            example: true,
          },
          createdAt: {
            type: 'string',
            format: 'date-time',
          },
          updatedAt: {
            type: 'string',
            format: 'date-time',
          },
        },
      },
      LoginRequest: {
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: {
            type: 'string',
            format: 'email',
            example: 'admin@webo.com',
          },
          password: {
            type: 'string',
            format: 'password',
            example: '123@Webo#',
          },
        },
      },
      LoginSuccessResponse: {
        type: 'object',
        properties: {
          statusCode: { type: 'integer', example: 200 },
          success: { type: 'boolean', example: true },
          message: { type: 'string', example: 'Login successful' },
          data: {
            type: 'object',
            properties: {
              admin: { $ref: '#/components/schemas/Admin' },
              accessToken: {
                type: 'string',
                example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
              },
              expiresIn: { type: 'string', example: '1d' },
              tokenType: { type: 'string', example: 'Bearer' },
            },
          },
        },
      },
      MeSuccessResponse: {
        type: 'object',
        properties: {
          statusCode: { type: 'integer', example: 200 },
          success: { type: 'boolean', example: true },
          message: { type: 'string', example: 'Admin profile retrieved' },
          data: {
            type: 'object',
            properties: {
              admin: { $ref: '#/components/schemas/Admin' },
            },
          },
        },
      },
      SuccessMessageResponse: {
        type: 'object',
        properties: {
          statusCode: { type: 'integer', example: 200 },
          success: { type: 'boolean', example: true },
          message: { type: 'string', example: 'Logout successful' },
          data: { nullable: true, example: null },
        },
      },
      ErrorResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          message: { type: 'string', example: 'Invalid email or password' },
          errors: {
            type: 'array',
            items: { type: 'string' },
            example: [],
          },
          data: { nullable: true, example: null },
        },
      },
      HealthResponse: {
        type: 'object',
        properties: {
          statusCode: { type: 'integer', example: 200 },
          success: { type: 'boolean', example: true },
          message: { type: 'string', example: 'Server is healthy' },
          data: {
            type: 'object',
            properties: {
              status: { type: 'string', example: 'ok' },
              service: {
                type: 'string',
                example: 'Webologyx Email & Recruitment API',
              },
              timestamp: { type: 'string', format: 'date-time' },
              uptime: { type: 'number', example: 12.345 },
              environment: { type: 'string', example: 'development' },
              database: {
                type: 'object',
                properties: {
                  status: { type: 'string', example: 'connected' },
                  readyState: { type: 'integer', example: 1 },
                },
              },
            },
          },
        },
      },
      GmailAccount: {
        type: 'object',
        properties: {
          _id: { type: 'string', example: '65f1a2b3c4d5e6f7a8b9c0d1' },
          email: {
            type: 'string',
            format: 'email',
            example: 'hr@company.com',
          },
          googleAccountId: { type: 'string', example: '1234567890' },
          connectionStatus: {
            type: 'string',
            enum: ['connected', 'disconnected', 'error', 'revoked'],
            example: 'connected',
          },
          tokenExpiry: { type: 'string', format: 'date-time' },
          lastSyncAt: {
            type: 'string',
            format: 'date-time',
            nullable: true,
            example: null,
          },
          lastError: { type: 'string', nullable: true, example: null },
          connectedBy: { type: 'string', example: '65f1a2b3c4d5e6f7a8b9c0aa' },
          scopes: {
            type: 'array',
            items: { type: 'string' },
            example: ['https://www.googleapis.com/auth/gmail.readonly'],
          },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      GmailConnectResponse: {
        type: 'object',
        properties: {
          statusCode: { type: 'integer', example: 200 },
          success: { type: 'boolean', example: true },
          message: {
            type: 'string',
            example:
              'Open authorizationUrl in a browser to connect a Gmail account',
          },
          data: {
            type: 'object',
            properties: {
              authorizationUrl: {
                type: 'string',
                example: 'https://accounts.google.com/o/oauth2/v2/auth?...',
              },
              state: { type: 'string', example: 'a1b2c3d4e5f6...' },
              expiresAt: { type: 'string', format: 'date-time' },
            },
          },
        },
      },
      GmailConnectedResponse: {
        type: 'object',
        properties: {
          statusCode: { type: 'integer', example: 200 },
          success: { type: 'boolean', example: true },
          message: {
            type: 'string',
            example: 'Gmail account connected successfully',
          },
          data: {
            type: 'object',
            properties: {
              account: { $ref: '#/components/schemas/GmailAccount' },
            },
          },
        },
      },
      GmailAccountsListResponse: {
        type: 'object',
        properties: {
          statusCode: { type: 'integer', example: 200 },
          success: { type: 'boolean', example: true },
          message: {
            type: 'string',
            example: 'Gmail accounts retrieved successfully',
          },
          data: {
            type: 'object',
            properties: {
              accounts: {
                type: 'array',
                items: { $ref: '#/components/schemas/GmailAccount' },
              },
            },
          },
        },
      },
      GmailAccountStatusResponse: {
        type: 'object',
        properties: {
          statusCode: { type: 'integer', example: 200 },
          success: { type: 'boolean', example: true },
          message: {
            type: 'string',
            example: 'Gmail account status retrieved',
          },
          data: {
            type: 'object',
            properties: {
              account: { $ref: '#/components/schemas/GmailAccount' },
              accessTokenValid: { type: 'boolean', example: true },
              tokenRefreshed: { type: 'boolean', example: false },
              needsReconnect: { type: 'boolean', example: false },
              error: { type: 'string' },
            },
          },
        },
      },
      EmailAttachment: {
        type: 'object',
        properties: {
          _id: { type: 'string' },
          filename: { type: 'string', example: 'resume.pdf' },
          mimeType: { type: 'string', example: 'application/pdf' },
          size: { type: 'integer', example: 204800 },
          gmailAttachmentId: { type: 'string' },
          storageKey: { type: 'string' },
          storageUrl: { type: 'string' },
          storageProvider: {
            type: 'string',
            enum: ['s3', 'local', 'gridfs', 'none'],
          },
          downloaded: { type: 'boolean', example: true },
          skippedReason: { type: 'string', nullable: true },
        },
      },
      Email: {
        type: 'object',
        properties: {
          _id: { type: 'string' },
          gmailAccount: { type: 'string' },
          connectedBy: { type: 'string' },
          gmailMessageId: { type: 'string' },
          threadId: { type: 'string' },
          senderName: { type: 'string', example: 'Jane Doe' },
          senderEmail: {
            type: 'string',
            example: 'jane@example.com',
          },
          recipient: { type: 'string', example: 'hr@company.com' },
          subject: { type: 'string', example: 'Application for Developer' },
          bodyText: { type: 'string' },
          bodyHtml: { type: 'string' },
          snippet: { type: 'string' },
          receivedAt: { type: 'string', format: 'date-time' },
          hasAttachments: { type: 'boolean', example: true },
          attachments: {
            type: 'array',
            items: { $ref: '#/components/schemas/EmailAttachment' },
          },
          processingStatus: {
            type: 'string',
            enum: ['pending', 'processing', 'processed', 'failed'],
          },
          category: { type: 'string', enum: ['pending'] },
          isRead: { type: 'boolean' },
          labelIds: { type: 'array', items: { type: 'string' } },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      EmailListResponse: {
        type: 'object',
        properties: {
          statusCode: { type: 'integer', example: 200 },
          success: { type: 'boolean', example: true },
          message: { type: 'string' },
          data: {
            type: 'object',
            properties: {
              emails: {
                type: 'array',
                items: { $ref: '#/components/schemas/Email' },
              },
              pagination: {
                type: 'object',
                properties: {
                  page: { type: 'integer', example: 1 },
                  limit: { type: 'integer', example: 20 },
                  total: { type: 'integer', example: 42 },
                  totalPages: { type: 'integer', example: 3 },
                  hasNextPage: { type: 'boolean' },
                  hasPrevPage: { type: 'boolean' },
                },
              },
            },
          },
        },
      },
      EmailDetailResponse: {
        type: 'object',
        properties: {
          statusCode: { type: 'integer', example: 200 },
          success: { type: 'boolean', example: true },
          message: { type: 'string' },
          data: {
            type: 'object',
            properties: {
              email: { $ref: '#/components/schemas/Email' },
            },
          },
        },
      },
      EmailAttachmentsResponse: {
        type: 'object',
        properties: {
          statusCode: { type: 'integer', example: 200 },
          success: { type: 'boolean', example: true },
          message: { type: 'string' },
          data: {
            type: 'object',
            properties: {
              emailId: { type: 'string' },
              subject: { type: 'string' },
              hasAttachments: { type: 'boolean' },
              attachments: {
                type: 'array',
                items: { $ref: '#/components/schemas/EmailAttachment' },
              },
            },
          },
        },
      },
      EmailSyncQueuedResponse: {
        type: 'object',
        properties: {
          statusCode: { type: 'integer', example: 202 },
          success: { type: 'boolean', example: true },
          message: { type: 'string', example: 'Email synchronization queued' },
          data: {
            type: 'object',
            properties: {
              syncJob: { type: 'object' },
              queue: { type: 'string', enum: ['bullmq', 'inline'] },
            },
          },
        },
      },
      EmailSyncStatusResponse: {
        type: 'object',
        properties: {
          statusCode: { type: 'integer', example: 200 },
          success: { type: 'boolean', example: true },
          message: { type: 'string' },
          data: {
            type: 'object',
            properties: {
              isSyncing: { type: 'boolean' },
              activeJob: { type: 'object', nullable: true },
              latestJob: { type: 'object', nullable: true },
              accounts: { type: 'array', items: { type: 'object' } },
              pollingIntervalMs: { type: 'integer', example: 300000 },
              syncEnabled: { type: 'boolean', example: true },
            },
          },
        },
      },
      Candidate: {
        type: 'object',
        properties: {
          _id: { type: 'string' },
          fullName: { type: 'string', nullable: true },
          email: { type: 'string', nullable: true },
          phone: { type: 'string', nullable: true },
          alternatePhone: { type: 'string', nullable: true },
          location: { type: 'string', nullable: true },
          currentCompany: { type: 'string', nullable: true },
          currentDesignation: { type: 'string', nullable: true },
          totalExperience: { type: 'string', nullable: true },
          relevantExperience: { type: 'string', nullable: true },
          technicalSkills: { type: 'array', items: { type: 'string' } },
          previousCompanies: { type: 'array', items: { type: 'string' } },
          education: { type: 'string', nullable: true },
          degree: { type: 'string', nullable: true },
          university: { type: 'string', nullable: true },
          graduationYear: { type: 'string', nullable: true },
          certifications: { type: 'array', items: { type: 'string' } },
          linkedinUrl: { type: 'string', nullable: true },
          portfolioUrl: { type: 'string', nullable: true },
          currentSalary: { type: 'string', nullable: true },
          expectedSalary: { type: 'string', nullable: true },
          noticePeriod: { type: 'string', nullable: true },
          status: {
            type: 'string',
            enum: [
              'new',
              'under_review',
              'shortlisted',
              'interview_scheduled',
              'interview_completed',
              'selected',
              'offer_released',
              'hired',
              'rejected',
              'on_hold',
            ],
          },
          source: {
            type: 'string',
            enum: ['gmail', 'website'],
            description: 'Primary acquisition channel',
          },
          sources: {
            type: 'array',
            items: { type: 'string', enum: ['gmail', 'website'] },
          },
          appliedPosition: { type: 'string', nullable: true },
          jobId: { type: 'string', nullable: true },
          interviews: { type: 'array', items: { type: 'object' } },
          evaluation: { type: 'object' },
          rejection: { type: 'object', nullable: true },
          recruitmentDetails: { type: 'object' },
          extractionStatus: {
            type: 'string',
            enum: ['pending', 'processing', 'completed', 'partial', 'failed'],
          },
          needsManualReview: { type: 'boolean' },
          missingFields: { type: 'array', items: { type: 'string' } },
          applicationDate: { type: 'string', format: 'date-time' },
        },
      },
      Resume: {
        type: 'object',
        properties: {
          _id: { type: 'string' },
          originalFilename: { type: 'string' },
          mimeType: { type: 'string' },
          size: { type: 'integer' },
          version: { type: 'integer' },
          extractionStatus: {
            type: 'string',
            enum: ['pending', 'processing', 'processed', 'failed'],
          },
          storageUrl: { type: 'string' },
          isDuplicateFile: { type: 'boolean' },
          ocrUsed: { type: 'boolean' },
        },
      },
    },
  },
  security: [],
};

const options = {
  definition: swaggerDefinition,
  apis: [
    toPosixGlob('../routes/*.js'),
    toPosixGlob('../controllers/*.js'),
    toPosixGlob('../docs/*.js'),
  ],
};

const swaggerSpec = swaggerJsdoc(options);

module.exports = swaggerSpec;
