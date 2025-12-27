import axios, { AxiosError } from 'axios';

/**
 * Configuration for Gemini API requests
 */
export interface GeminiConfig {
    temperature: number;
    maxOutputTokens: number;
}

/**
 * Response structure from Gemini API
 */
interface GeminiResponse {
    candidates: Array<{
        content: {
            parts: Array<{
                text: string;
            }>;
        };
    }>;
}

/**
 * Error response from Gemini API
 */
interface GeminiErrorResponse {
    error: {
        code: number;
        message: string;
        status: string;
    };
}

/**
 * Gemini API wrapper with 60-second timeout
 */
export class GeminiClient {
    private readonly apiKey: string;
    private readonly baseUrl: string = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
    private readonly timeoutMs: number = 60000; // 60 seconds

    constructor(apiKey: string) {
        if (!apiKey) {
            throw new Error('Gemini API key is required');
        }
        this.apiKey = apiKey;
    }

    /**
     * Generate content using Gemini API
     * @param prompt - The prompt to send to the model
     * @param config - Generation configuration (temperature, maxOutputTokens)
     * @returns The generated text response
     */
    async generateContent(prompt: string, config: GeminiConfig): Promise<string> {
        const url = `${this.baseUrl}?key=${this.apiKey}`;

        const requestBody = {
            contents: [
                {
                    parts: [
                        {
                            text: prompt,
                        },
                    ],
                },
            ],
            generationConfig: {
                temperature: config.temperature,
                maxOutputTokens: config.maxOutputTokens,
            },
        };

        try {
            const response = await axios.post<GeminiResponse>(url, requestBody, {
                headers: {
                    'Content-Type': 'application/json',
                },
                timeout: this.timeoutMs,
            });

            // Extract text from response
            const text = response.data?.candidates?.[0]?.content?.parts?.[0]?.text;

            if (!text) {
                throw new Error('Empty response from Gemini API');
            }

            return text;
        } catch (error) {
            if (axios.isAxiosError(error)) {
                const axiosError = error as AxiosError<GeminiErrorResponse>;

                // Handle timeout
                if (axiosError.code === 'ECONNABORTED') {
                    throw new Error('Gemini API request timed out after 60 seconds');
                }

                // Handle API errors
                if (axiosError.response?.data?.error) {
                    const apiError = axiosError.response.data.error;
                    throw new Error(`Gemini API error: ${apiError.message} (${apiError.status})`);
                }

                // Handle network errors
                if (axiosError.code === 'ENOTFOUND' || axiosError.code === 'ECONNREFUSED') {
                    throw new Error('Unable to connect to Gemini API. Check your network connection.');
                }

                // Handle HTTP status errors
                if (axiosError.response?.status) {
                    const status = axiosError.response.status;
                    if (status === 401 || status === 403) {
                        throw new Error('Invalid or unauthorized Gemini API key');
                    }
                    if (status === 429) {
                        throw new Error('Gemini API rate limit exceeded. Please try again later.');
                    }
                    if (status >= 500) {
                        throw new Error('Gemini API server error. Please try again later.');
                    }
                    throw new Error(`Gemini API HTTP error: ${status}`);
                }

                throw new Error(`Gemini API request failed: ${axiosError.message}`);
            }

            // Re-throw non-Axios errors
            throw error;
        }
    }

    /**
     * Check if the API key is valid by making a minimal request
     */
    async validateApiKey(): Promise<boolean> {
        try {
            await this.generateContent('Hello', { temperature: 0.1, maxOutputTokens: 10 });
            return true;
        } catch (error) {
            if (error instanceof Error && error.message.includes('unauthorized')) {
                return false;
            }
            // Other errors might be temporary, so we assume the key might be valid
            return true;
        }
    }
}

/**
 * Create a Gemini client instance
 */
export function createGeminiClient(apiKey: string): GeminiClient {
    return new GeminiClient(apiKey);
}
