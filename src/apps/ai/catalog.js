// Catálogo de modelos abiertos en formato GGUF (Hugging Face).
// size: tamaño aproximado del archivo Q4_K_M en bytes · score: calidad relativa
// (sirve para elegir el mejor que cabe en el equipo) · ollama: nombre equivalente en Ollama.
// El archivo exacto se busca en el repositorio al descargar (si no está «file», se elige Q4_K_M).
const GB = 2 ** 30;
const CATALOG = [
  { id: 'qwen2.5-0.5b', name: 'Qwen 2.5 · 0,5B', maker: 'Alibaba', repo: 'bartowski/Qwen2.5-0.5B-Instruct-GGUF', size: 0.4 * GB, score: 10, tags: ['chat', 'small'], ollama: 'qwen2.5:0.5b', desc: 'Diminuto y muy rápido. Para equipos muy modestos o pruebas.' },
  { id: 'llama3.2-1b', name: 'Llama 3.2 · 1B', maker: 'Meta', repo: 'bartowski/Llama-3.2-1B-Instruct-GGUF', size: 0.8 * GB, score: 14, tags: ['chat', 'small'], ollama: 'llama3.2:1b', desc: 'Ligero y ágil. Va bien en casi cualquier ordenador.' },
  { id: 'gemma2-2b', name: 'Gemma 2 · 2B', maker: 'Google', repo: 'bartowski/gemma-2-2b-it-GGUF', size: 1.7 * GB, score: 20, tags: ['chat', 'small'], ollama: 'gemma2:2b', desc: 'Pequeño pero sorprendentemente capaz, buen español.' },
  { id: 'llama3.2-3b', name: 'Llama 3.2 · 3B', maker: 'Meta', repo: 'bartowski/Llama-3.2-3B-Instruct-GGUF', size: 2.0 * GB, score: 24, tags: ['chat', 'small'], ollama: 'llama3.2:3b', desc: 'Equilibrado para portátiles: resume, redacta y responde.' },
  { id: 'phi3.5-mini', name: 'Phi 3.5 mini', maker: 'Microsoft', repo: 'bartowski/Phi-3.5-mini-instruct-GGUF', size: 2.4 * GB, score: 25, tags: ['chat', 'small'], ollama: 'phi3.5', desc: 'Bueno razonando para su tamaño. Mejor en inglés.' },
  { id: 'qwen3-4b', name: 'Qwen 3 · 4B', maker: 'Alibaba', repo: 'bartowski/Qwen_Qwen3-4B-GGUF', size: 2.5 * GB, score: 34, tags: ['chat', 'reason', 'small'], ollama: 'qwen3:4b', desc: 'Piensa antes de responder. Muy completo para equipos con 8 GB.' },
  { id: 'gemma3-4b', name: 'Gemma 3 · 4B', maker: 'Google', repo: 'bartowski/google_gemma-3-4b-it-GGUF', size: 2.5 * GB, score: 33, tags: ['chat', 'small'], ollama: 'gemma3:4b', desc: 'Respuestas cuidadas y buen nivel en muchos idiomas.' },
  { id: 'qwen2.5-coder-7b', name: 'Qwen 2.5 Coder · 7B', maker: 'Alibaba', repo: 'bartowski/Qwen2.5-Coder-7B-Instruct-GGUF', size: 4.7 * GB, score: 40, tags: ['code'], ollama: 'qwen2.5-coder:7b', desc: 'Especializado en programación: escribe, explica y corrige código.' },
  { id: 'deepseek-r1-7b', name: 'DeepSeek R1 Distill · 7B', maker: 'DeepSeek', repo: 'bartowski/DeepSeek-R1-Distill-Qwen-7B-GGUF', size: 4.7 * GB, score: 38, tags: ['reason'], ollama: 'deepseek-r1:7b', desc: 'Razonamiento paso a paso para matemáticas y lógica.' },
  { id: 'llama3.1-8b', name: 'Llama 3.1 · 8B', maker: 'Meta', repo: 'bartowski/Meta-Llama-3.1-8B-Instruct-GGUF', size: 4.9 * GB, score: 42, tags: ['chat'], ollama: 'llama3.1:8b', desc: 'Un clásico fiable para el día a día.' },
  { id: 'qwen3-8b', name: 'Qwen 3 · 8B', maker: 'Alibaba', repo: 'bartowski/Qwen_Qwen3-8B-GGUF', size: 5.0 * GB, score: 52, tags: ['chat', 'reason', 'code'], ollama: 'qwen3:8b', desc: 'Muy buen todoterreno: conversa, razona y programa.' },
  { id: 'gemma3-12b', name: 'Gemma 3 · 12B', maker: 'Google', repo: 'bartowski/google_gemma-3-12b-it-GGUF', size: 7.3 * GB, score: 58, tags: ['chat'], ollama: 'gemma3:12b', desc: 'Calidad alta para escribir y resumir. Necesita un buen equipo.' },
  { id: 'mistral-nemo-12b', name: 'Mistral Nemo · 12B', maker: 'Mistral AI', repo: 'bartowski/Mistral-Nemo-Instruct-2407-GGUF', size: 7.5 * GB, score: 50, tags: ['chat'], ollama: 'mistral-nemo', desc: 'Europeo, natural en español y con contexto largo.' },
  { id: 'qwen3-14b', name: 'Qwen 3 · 14B', maker: 'Alibaba', repo: 'bartowski/Qwen_Qwen3-14B-GGUF', size: 9.0 * GB, score: 64, tags: ['chat', 'reason', 'code'], ollama: 'qwen3:14b', desc: 'Un salto de calidad notable si tienes 16 GB o una buena gráfica.' },
  { id: 'gpt-oss-20b', name: 'gpt-oss · 20B', maker: 'OpenAI', repo: 'ggml-org/gpt-oss-20b-GGUF', file: 'gpt-oss-20b-mxfp4.gguf', size: 12.1 * GB, score: 68, tags: ['chat', 'reason', 'code'], ollama: 'gpt-oss:20b', desc: 'Modelo abierto de OpenAI con razonamiento. Rápido para su tamaño.' },
  { id: 'mistral-small-24b', name: 'Mistral Small · 24B', maker: 'Mistral AI', repo: 'bartowski/Mistral-Small-24B-Instruct-2501-GGUF', size: 14.3 * GB, score: 66, tags: ['chat'], ollama: 'mistral-small:24b', desc: 'Muy buena redacción y conocimiento general.' },
  { id: 'gemma3-27b', name: 'Gemma 3 · 27B', maker: 'Google', repo: 'bartowski/google_gemma-3-27b-it-GGUF', size: 16.5 * GB, score: 70, tags: ['chat'], ollama: 'gemma3:27b', desc: 'De los mejores modelos abiertos para conversar. Pide 32 GB.' },
  { id: 'qwen3-30b-a3b', name: 'Qwen 3 · 30B A3B', maker: 'Alibaba', repo: 'bartowski/Qwen_Qwen3-30B-A3B-GGUF', size: 18.6 * GB, score: 72, tags: ['chat', 'reason', 'code'], ollama: 'qwen3:30b', desc: 'Grande pero rápido: solo activa una parte del modelo en cada palabra.' },
  { id: 'qwen2.5-32b', name: 'Qwen 2.5 · 32B', maker: 'Alibaba', repo: 'bartowski/Qwen2.5-32B-Instruct-GGUF', size: 19.9 * GB, score: 69, tags: ['chat', 'code'], ollama: 'qwen2.5:32b', desc: 'Muy capaz en tareas largas y de programación.' },
  { id: 'llama3.3-70b', name: 'Llama 3.3 · 70B', maker: 'Meta', repo: 'bartowski/Llama-3.3-70B-Instruct-GGUF', size: 42.5 * GB, score: 78, tags: ['chat'], ollama: 'llama3.3:70b', desc: 'Calidad de primer nivel. Solo para estaciones con 64 GB o más.' },
];
module.exports = { CATALOG };
