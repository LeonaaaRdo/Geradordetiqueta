const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

// Função simples para ler o .env.local sem dependências externas
function loadEnv() {
    const envPath = path.resolve(__dirname, '.env.local');
    if (!fs.existsSync(envPath)) return {};
    const content = fs.readFileSync(envPath, 'utf-8');
    const env = {};
    content.split('\n').forEach(line => {
        const [key, ...value] = line.split('=');
        if (key && value) {
            env[key.trim()] = value.join('=').trim();
        }
    });
    return env;
}

const env = loadEnv();
const TOKEN = env.GITHUB_TOKEN;
const REPO = env.GITHUB_REPO;
const LOG_FILE = path.resolve(__dirname, 'automation.log');

function log(message) {
    const timestamp = new Date().toLocaleString('pt-BR');
    const line = `[${timestamp}] ${message}\n`;
    fs.appendFileSync(LOG_FILE, line);
    console.log(line);
}

async function run() {
    try {
        if (!TOKEN || !REPO) {
            throw new Error('GITHUB_TOKEN ou GITHUB_REPO não configurados no .env.local');
        }

        // 1. Verificar se há mudanças
        const status = execSync('git status --porcelain').toString().trim();
        if (!status) {
            log('Nenhuma alteração detectada. Ignorando commit/push.');
            return;
        }

        log('Alterações detectadas. Iniciando sincronização...');

        // 2. Incrementar versão (opcional - patch)
        try {
            log('Incrementando versão do projeto...');
            execSync('npm version patch --no-git-tag-version');
        } catch (e) {
            log('Aviso: Falha ao incrementar versão, continuando...');
        }

        // 3. Configurar remote com token
        // Remove origin se existir para evitar conflito de credenciais
        try { execSync('git remote remove origin'); } catch (e) {}
        
        const authenticatedRepo = REPO.replace('https://', `https://${TOKEN}@`);
        execSync(`git remote add origin ${authenticatedRepo}`);

        // 4. Git Add e Commit
        execSync('git add .');
        const commitMsg = `auto: atualização após execução bem-sucedida [${new Date().toISOString()}]`;
        execSync(`git commit -m "${commitMsg}"`);
        
        // 5. Git Push
        const branch = execSync('git rev-parse --abbrev-ref HEAD').toString().trim();
        log(`Enviando alterações para branch: ${branch}...`);
        execSync(`git push -f origin ${branch}`);

        log(`🚀 SUCESSO: Projeto versionado e enviado para ${REPO}`);
    } catch (error) {
        const errorMsg = error.stderr ? error.stderr.toString() : error.message;
        log(`❌ FALHA na automação: ${errorMsg}`);
        process.exit(1);
    }
}

run();
