import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { createGeminiClient } from './llm';
import {
    createEvaluationAgent,
    parseJsonString,
    validateWeights,
    DEFAULTS,
    EvaluationInput,
    ScoringWeights,
} from './agent';

// Load environment variables
dotenv.config();

// Initialize Express app
const app = express();
const PORT = process.env.PORT || 3000;

// Get API key
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

// Log API key status on startup (don't log the key itself)
if (GEMINI_API_KEY) {
    const maskedKey = `${GEMINI_API_KEY.substring(0, 4)}...${GEMINI_API_KEY.substring(GEMINI_API_KEY.length - 4)}`;
    console.log(`✓ Gemini API key configured: ${maskedKey}`);
} else {
    console.error('✗ Warning: GEMINI_API_KEY is not set. API calls will fail.');
}

// Initialize Gemini client and agent (will be validated on first request)
const geminiClient = GEMINI_API_KEY ? createGeminiClient(GEMINI_API_KEY) : null;
const evaluationAgent = geminiClient ? createEvaluationAgent(geminiClient) : null;

// Middleware
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Request logging middleware
app.use((req: Request, _res: Response, next: NextFunction) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
    next();
});

/**
 * Health check endpoint
 */
app.get('/health', (_req: Request, res: Response) => {
    const health = {
        status: 'ok',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        apiKeyConfigured: !!GEMINI_API_KEY,
    };
    res.json(health);
});

/**
 * Request body type for /evaluate endpoint
 */
interface EvaluateRequestBody {
    githubs?: string;
    resume?: string;
    idea?: string;
    bios?: string;
    weights?: string;
    temperature?: number;
    maxTokens?: number;
}

/**
 * Evaluation endpoint
 */
app.post('/evaluate', async (req: Request<object, object, EvaluateRequestBody>, res: Response): Promise<void> => {
    // Check if agent is initialized
    if (!evaluationAgent) {
        res.status(503).json({
            error: 'Service unavailable',
            message: 'Gemini API key is not configured. Set GEMINI_API_KEY environment variable.',
        });
        return;
    }

    try {
        const body = req.body;

        // Parse GitHub URLs from JSON string
        let githubs: string[] = [];
        if (body.githubs) {
            try {
                githubs = parseJsonString<string[]>(body.githubs, 'githubs');
                if (!Array.isArray(githubs)) {
                    throw new Error('githubs must be a JSON array of strings');
                }
            } catch (error) {
                res.status(400).json({
                    error: 'Invalid input',
                    message: error instanceof Error ? error.message : 'Invalid githubs format',
                });
                return;
            }
        }

        // Parse weights from JSON string
        let weights: ScoringWeights;
        if (body.weights) {
            try {
                const parsedWeights = parseJsonString<unknown>(body.weights, 'weights');
                weights = validateWeights(parsedWeights);
            } catch (error) {
                res.status(400).json({
                    error: 'Invalid input',
                    message: error instanceof Error ? error.message : 'Invalid weights format',
                });
                return;
            }
        } else {
            weights = validateWeights({});
        }

        // Extract other fields with defaults
        const resume = body.resume || '';
        const idea = body.idea || '';
        const bios = body.bios || '';
        const temperature = typeof body.temperature === 'number' ? body.temperature : DEFAULTS.temperature;
        const maxTokens = typeof body.maxTokens === 'number'
            ? Math.max(body.maxTokens, DEFAULTS.minMaxTokens)
            : DEFAULTS.maxTokens;

        // Build evaluation input
        const input: EvaluationInput = {
            githubs,
            resume,
            idea,
            bios,
            weights,
            temperature,
            maxTokens,
        };

        console.log(`[${new Date().toISOString()}] Starting evaluation...`);
        console.log(`  - GitHub profiles: ${githubs.length}`);
        console.log(`  - Temperature: ${temperature}`);
        console.log(`  - Max tokens: ${maxTokens}`);
        console.log(`  - Weights: github=${weights.github}%, resume=${weights.resume}%, idea=${weights.idea}%, bios=${weights.bios}%`);

        // Run evaluation
        const startTime = Date.now();
        const result = await evaluationAgent.evaluate(input);
        const duration = Date.now() - startTime;

        console.log(`[${new Date().toISOString()}] Evaluation completed in ${duration}ms`);
        console.log(`  - Total score: ${result.totalScore}`);

        res.json(result);
    } catch (error) {
        console.error(`[${new Date().toISOString()}] Evaluation error:`, error);

        // Determine appropriate status code based on error type
        let statusCode = 500;
        let errorMessage = 'Internal server error';

        if (error instanceof Error) {
            errorMessage = error.message;

            if (errorMessage.includes('timed out')) {
                statusCode = 504; // Gateway Timeout
            } else if (errorMessage.includes('rate limit')) {
                statusCode = 429; // Too Many Requests
            } else if (errorMessage.includes('unauthorized') || errorMessage.includes('Invalid')) {
                statusCode = 401; // Unauthorized
            } else if (errorMessage.includes('Invalid input') || errorMessage.includes('Invalid JSON')) {
                statusCode = 400; // Bad Request
            }
        }

        res.status(statusCode).json({
            error: statusCode === 500 ? 'Internal server error' : 'Request failed',
            message: errorMessage,
        });
    }
});

/**
 * 404 handler
 */
app.use((_req: Request, res: Response) => {
    res.status(404).json({
        error: 'Not found',
        message: 'The requested endpoint does not exist',
    });
});

/**
 * Global error handler
 */
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled error:', err);
    res.status(500).json({
        error: 'Internal server error',
        message: process.env.NODE_ENV === 'development' ? err.message : 'An unexpected error occurred',
    });
});

// Start server
app.listen(PORT, () => {
    console.log('');
    console.log('='.repeat(50));
    console.log('  Pre-Evaluation AI Agent');
    console.log('='.repeat(50));
    console.log(`  Server running on port ${PORT}`);
    console.log(`  Health check: http://localhost:${PORT}/health`);
    console.log(`  Evaluate: POST http://localhost:${PORT}/evaluate`);
    console.log('='.repeat(50));
    console.log('');
});

export default app;
