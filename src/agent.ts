import { GeminiClient, GeminiConfig } from './llm';

/**
 * Weights for scoring categories
 */
export interface ScoringWeights {
    github: number;
    resume: number;
    idea: number;
    bios: number;
}

/**
 * Input for evaluation
 */
export interface EvaluationInput {
    githubs: string[];
    resume: string;
    idea: string;
    bios: string;
    weights: ScoringWeights;
    temperature: number;
    maxTokens: number;
}

/**
 * Reasoning for each category
 */
export interface EvaluationReasoning {
    github: string;
    resume: string;
    idea: string;
    bios: string;
}

/**
 * Output from evaluation
 */
export interface EvaluationOutput {
    githubScore: number;
    resumeScore: number;
    ideaScore: number;
    biosScore: number;
    totalScore: number;
    reasoning: EvaluationReasoning;
}

/**
 * Default weights for scoring
 */
export const DEFAULT_WEIGHTS: ScoringWeights = {
    github: 30,
    resume: 20,
    idea: 40,
    bios: 10,
};

/**
 * Default configuration values
 */
export const DEFAULTS = {
    temperature: 0.3,
    maxTokens: 4096,
    minMaxTokens: 4096,
};

/**
 * Build the evaluation prompt for Gemini
 */
function buildPrompt(input: EvaluationInput): string {
    const githubList = input.githubs.length > 0
        ? input.githubs.map((url, i) => `  ${i + 1}. ${url}`).join('\n')
        : '  No GitHub profiles provided';

    return `You are a strict hackathon pre-evaluation agent. Your job is to evaluate a team's potential based on their GitHub profiles, resumes, hackathon idea, and bios.

EVALUATION CRITERIA:
- Be realistic and fair. Average teams should score 50-70.
- Only exceptional teams with proven track records and innovative ideas should score 90+.
- Weak submissions with minimal effort should score below 40.
- Consider: technical skill, innovation, feasibility, team composition, and execution potential.

SCORING WEIGHTS:
- GitHub (${input.weights.github}%): Code quality, project history, contributions, languages, activity
- Resume (${input.weights.resume}%): Relevant experience, skills, education, achievements
- Idea (${input.weights.idea}%): Innovation, feasibility, market potential, technical complexity
- Bios (${input.weights.bios}%): Team dynamics, complementary skills, passion, communication

TEAM DATA:

GitHub Profiles:
${githubList}

Resume Summary:
${input.resume || 'No resume provided'}

Hackathon Idea:
${input.idea || 'No idea provided'}

Team Bios:
${input.bios || 'No bios provided'}

INSTRUCTIONS:
1. Evaluate each category on a scale of 0-100
2. Calculate the weighted total score
3. Provide exactly ONE sentence of reasoning per category
4. Output ONLY valid JSON, no markdown code blocks, no additional text

OUTPUT FORMAT (strict JSON only):
{
  "githubScore": <number 0-100>,
  "resumeScore": <number 0-100>,
  "ideaScore": <number 0-100>,
  "biosScore": <number 0-100>,
  "totalScore": <weighted average>,
  "reasoning": {
    "github": "<1 sentence>",
    "resume": "<1 sentence>",
    "idea": "<1 sentence>",
    "bios": "<1 sentence>"
  }
}`;
}

/**
 * Clean markdown code blocks from LLM response
 */
function cleanMarkdown(text: string): string {
    let cleaned = text.trim();

    // Remove markdown code blocks (```json ... ``` or ``` ... ```)
    const codeBlockRegex = /^```(?:json)?\s*\n?([\s\S]*?)\n?```$/;
    const match = cleaned.match(codeBlockRegex);
    if (match) {
        cleaned = match[1].trim();
    }

    // Remove any leading/trailing backticks that might remain
    cleaned = cleaned.replace(/^`+|`+$/g, '').trim();

    return cleaned;
}

/**
 * Validate and clamp a score to 0-100 range
 */
function validateScore(score: unknown, fieldName: string): number {
    if (typeof score !== 'number' || isNaN(score)) {
        throw new Error(`Invalid ${fieldName}: expected number, got ${typeof score}`);
    }
    return Math.max(0, Math.min(100, Math.round(score)));
}

/**
 * Parse and validate the LLM response
 */
function parseResponse(responseText: string, weights: ScoringWeights): EvaluationOutput {
    const cleaned = cleanMarkdown(responseText);

    let parsed: unknown;
    try {
        parsed = JSON.parse(cleaned);
    } catch (error) {
        throw new Error(`Failed to parse LLM response as JSON: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }

    if (!parsed || typeof parsed !== 'object') {
        throw new Error('LLM response is not a valid object');
    }

    const data = parsed as Record<string, unknown>;

    // Validate and extract scores
    const githubScore = validateScore(data.githubScore, 'githubScore');
    const resumeScore = validateScore(data.resumeScore, 'resumeScore');
    const ideaScore = validateScore(data.ideaScore, 'ideaScore');
    const biosScore = validateScore(data.biosScore, 'biosScore');

    // Validate reasoning object
    if (!data.reasoning || typeof data.reasoning !== 'object') {
        throw new Error('Missing or invalid reasoning object in LLM response');
    }

    const reasoning = data.reasoning as Record<string, unknown>;

    const validateReasoning = (value: unknown, field: string): string => {
        if (typeof value !== 'string') {
            throw new Error(`Invalid reasoning.${field}: expected string`);
        }
        return value;
    };

    const evaluationReasoning: EvaluationReasoning = {
        github: validateReasoning(reasoning.github, 'github'),
        resume: validateReasoning(reasoning.resume, 'resume'),
        idea: validateReasoning(reasoning.idea, 'idea'),
        bios: validateReasoning(reasoning.bios, 'bios'),
    };

    // Calculate weighted total score
    const totalWeight = weights.github + weights.resume + weights.idea + weights.bios;
    const weightedSum =
        githubScore * weights.github +
        resumeScore * weights.resume +
        ideaScore * weights.idea +
        biosScore * weights.bios;
    const totalScore = Math.round((weightedSum / totalWeight) * 100) / 100;

    return {
        githubScore,
        resumeScore,
        ideaScore,
        biosScore,
        totalScore,
        reasoning: evaluationReasoning,
    };
}

/**
 * Evaluation Agent class
 */
export class EvaluationAgent {
    private readonly geminiClient: GeminiClient;

    constructor(geminiClient: GeminiClient) {
        this.geminiClient = geminiClient;
    }

    /**
     * Evaluate a hackathon team
     */
    async evaluate(input: EvaluationInput): Promise<EvaluationOutput> {
        // Build the prompt
        const prompt = buildPrompt(input);

        // Configure generation
        const config: GeminiConfig = {
            temperature: input.temperature,
            maxOutputTokens: Math.max(input.maxTokens, DEFAULTS.minMaxTokens),
        };

        // Call Gemini API
        const responseText = await this.geminiClient.generateContent(prompt, config);

        // Parse and validate response
        const result = parseResponse(responseText, input.weights);

        return result;
    }
}

/**
 * Create an evaluation agent instance
 */
export function createEvaluationAgent(geminiClient: GeminiClient): EvaluationAgent {
    return new EvaluationAgent(geminiClient);
}

/**
 * Parse JSON string inputs safely
 */
export function parseJsonString<T>(jsonString: string, fieldName: string): T {
    try {
        return JSON.parse(jsonString) as T;
    } catch (error) {
        throw new Error(`Invalid JSON in ${fieldName}: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
}

/**
 * Validate and normalize weights
 */
export function validateWeights(weights: unknown): ScoringWeights {
    if (!weights || typeof weights !== 'object') {
        return { ...DEFAULT_WEIGHTS };
    }

    const w = weights as Record<string, unknown>;

    const getWeight = (value: unknown, defaultValue: number): number => {
        if (typeof value === 'number' && !isNaN(value) && value >= 0) {
            return value;
        }
        return defaultValue;
    };

    return {
        github: getWeight(w.github, DEFAULT_WEIGHTS.github),
        resume: getWeight(w.resume, DEFAULT_WEIGHTS.resume),
        idea: getWeight(w.idea, DEFAULT_WEIGHTS.idea),
        bios: getWeight(w.bios, DEFAULT_WEIGHTS.bios),
    };
}
