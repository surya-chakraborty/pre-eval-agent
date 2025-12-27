# Pre-Evaluation AI Agent

A self-hosted AI agent for hackathon team pre-evaluation and scoring using Google Gemini API.

## Features

- 🎯 **Hackathon Team Scoring** - Evaluates GitHub profiles, resumes, ideas, and bios
- ⚖️ **Customizable Weights** - Configure scoring weights for each category
- 🤖 **Powered by Gemini** - Uses Google's Gemini 2.5 Flash model
- 🚀 **Production Ready** - Error handling, logging, CORS support
- 🐳 **Docker Support** - Easy containerized deployment
- 🔒 **Self-Hosted** - Full control over your data

## Quick Start

### Prerequisites

- Node.js 18+ 
- Google Gemini API key ([Get one here](https://aistudio.google.com/app/apikey))

### Installation

```bash
# Clone the repository
git clone <your-repo-url>
cd pre-eval-agent

# Install dependencies
npm install

# Configure environment
cp .env.example .env
# Edit .env and add your GEMINI_API_KEY
```

### Running the Server

#### Development Mode

```bash
npm run dev
```

The server will start with hot-reloading enabled.

#### Production Mode

```bash
# Build TypeScript
npm run build

# Start production server
npm start
```

The server runs on `http://localhost:3000` by default.

## API Endpoints

### Health Check

```http
GET /health
```

**Response:**
```json
{
  "status": "ok",
  "timestamp": "2024-01-01T00:00:00.000Z",
  "uptime": 123.456,
  "apiKeyConfigured": true
}
```

### Evaluate Team

```http
POST /evaluate
Content-Type: application/json
```

**Request Body:**
```json
{
  "githubs": "[\"https://github.com/user1\", \"https://github.com/user2\"]",
  "resume": "Team lead has 5 years of experience in ML...",
  "idea": "AI-powered code review tool that...",
  "bios": "John is a full-stack developer, Jane is a data scientist...",
  "weights": "{\"github\": 30, \"resume\": 20, \"idea\": 40, \"bios\": 10}",
  "temperature": 0.3,
  "maxTokens": 4096
}
```

**Note:** `githubs` and `weights` are JSON strings that will be parsed server-side.

**Response:**
```json
{
  "githubScore": 72,
  "resumeScore": 68,
  "ideaScore": 85,
  "biosScore": 70,
  "totalScore": 76.5,
  "reasoning": {
    "github": "Strong contribution history with diverse projects and clean code practices.",
    "resume": "Solid technical background with relevant hackathon experience.",
    "idea": "Innovative solution addressing a real market need with feasible implementation.",
    "bios": "Well-balanced team with complementary skills."
  }
}
```

## Configuration

### Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `GEMINI_API_KEY` | Yes | - | Your Google Gemini API key |
| `PORT` | No | 3000 | Server port |
| `NODE_ENV` | No | development | Environment mode |

### Scoring Weights

Default weights (can be overridden per request):

| Category | Weight | Description |
|----------|--------|-------------|
| GitHub | 30% | Code quality, projects, contributions |
| Resume | 20% | Experience, skills, education |
| Idea | 40% | Innovation, feasibility, potential |
| Bios | 10% | Team dynamics, complementary skills |

## Docker Deployment

### Build and Run

```bash
# Build the image
docker build -t pre-eval-agent .

# Run the container
docker run -d \
  --name pre-eval-agent \
  -p 3000:3000 \
  -e GEMINI_API_KEY=your_api_key_here \
  pre-eval-agent
```

### Docker Compose

Create a `docker-compose.yml`:

```yaml
version: '3.8'
services:
  pre-eval-agent:
    build: .
    ports:
      - "3000:3000"
    environment:
      - GEMINI_API_KEY=${GEMINI_API_KEY}
      - NODE_ENV=production
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "wget", "--spider", "http://localhost:3000/health"]
      interval: 30s
      timeout: 10s
      retries: 3
```

Run with:
```bash
docker-compose up -d
```

## Cloud Deployment

### Railway

1. Connect your GitHub repository to Railway
2. Add environment variable: `GEMINI_API_KEY`
3. Deploy automatically on push

### Render

1. Create a new Web Service on Render
2. Connect your repository
3. Set build command: `npm install && npm run build`
4. Set start command: `npm start`
5. Add environment variable: `GEMINI_API_KEY`

### DigitalOcean App Platform

1. Create a new App from your repository
2. Set the run command to `npm start`
3. Add environment variable: `GEMINI_API_KEY`

## Frontend Integration

### React/Next.js Example

```tsx
import { useState } from 'react';

interface EvaluationResult {
  githubScore: number;
  resumeScore: number;
  ideaScore: number;
  biosScore: number;
  totalScore: number;
  reasoning: {
    github: string;
    resume: string;
    idea: string;
    bios: string;
  };
}

export function useEvaluation() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<EvaluationResult | null>(null);

  const evaluate = async (data: {
    githubs: string[];
    resume: string;
    idea: string;
    bios: string;
    weights?: { github: number; resume: number; idea: number; bios: number };
  }) => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch('http://localhost:3000/evaluate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          githubs: JSON.stringify(data.githubs),
          resume: data.resume,
          idea: data.idea,
          bios: data.bios,
          weights: data.weights ? JSON.stringify(data.weights) : undefined,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || 'Evaluation failed');
      }

      const result: EvaluationResult = await response.json();
      setResult(result);
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  return { evaluate, loading, error, result };
}

// Usage in a component
function EvaluationForm() {
  const { evaluate, loading, error, result } = useEvaluation();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    await evaluate({
      githubs: ['https://github.com/user1', 'https://github.com/user2'],
      resume: 'Team has 10+ years combined experience...',
      idea: 'AI-powered solution for...',
      bios: 'John is a senior engineer...',
      weights: { github: 30, resume: 20, idea: 40, bios: 10 },
    });
  };

  return (
    <div>
      <form onSubmit={handleSubmit}>
        {/* Form fields */}
        <button type="submit" disabled={loading}>
          {loading ? 'Evaluating...' : 'Evaluate Team'}
        </button>
      </form>

      {error && <div className="error">{error}</div>}

      {result && (
        <div className="result">
          <h2>Total Score: {result.totalScore}</h2>
          <ul>
            <li>GitHub: {result.githubScore} - {result.reasoning.github}</li>
            <li>Resume: {result.resumeScore} - {result.reasoning.resume}</li>
            <li>Idea: {result.ideaScore} - {result.reasoning.idea}</li>
            <li>Bios: {result.biosScore} - {result.reasoning.bios}</li>
          </ul>
        </div>
      )}
    </div>
  );
}
```

### cURL Example

```bash
curl -X POST http://localhost:3000/evaluate \
  -H "Content-Type: application/json" \
  -d '{
    "githubs": "[\"https://github.com/user1\"]",
    "resume": "5 years of full-stack development experience",
    "idea": "AI-powered code review assistant",
    "bios": "Experienced team of 3 engineers",
    "weights": "{\"github\": 30, \"resume\": 20, \"idea\": 40, \"bios\": 10}"
  }'
```

## Error Handling

The API returns appropriate HTTP status codes:

| Code | Description |
|------|-------------|
| 200 | Success |
| 400 | Invalid input (malformed JSON, missing fields) |
| 401 | Invalid API key |
| 429 | Rate limit exceeded |
| 503 | Service unavailable (API key not configured) |
| 504 | Timeout (Gemini API took too long) |
| 500 | Internal server error |

## Development

### Project Structure

```
pre-eval-agent/
├── src/
│   ├── index.ts    # Express server, routes, middleware
│   ├── agent.ts    # Evaluation logic, prompt construction
│   └── llm.ts      # Gemini API client wrapper
├── package.json
├── tsconfig.json
├── .env.example
├── Dockerfile
└── README.md
```

### Scripts

- `npm run dev` - Start development server with hot-reload
- `npm run build` - Build TypeScript to JavaScript
- `npm start` - Run production server
- `npm run lint` - Type-check without emitting

## License

MIT
