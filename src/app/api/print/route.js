// Força o uso do runtime Node.js completo (necessário para net.Socket)
export const runtime = 'nodejs';

import net from 'net';

// ─── Constantes de Impressão ──────────────────────────────────────────────────
// Dimensões: 100mm x 50mm a 203 DPI
// 100mm / 25.4 * 203 = 799 dots (~800) | 50mm / 25.4 * 203 = 399 dots (~400)
const LABEL_WIDTH  = 800; // dots
const LABEL_HEIGHT = 400; // dots

export async function POST(req) {
  try {
    const { labels } = await req.json();

    const printerIp   = process.env.PRINTER_IP;
    const printerPort = parseInt(process.env.PRINTER_PORT || '9100');

    if (!printerIp) {
      return Response.json(
        { error: 'PRINTER_IP não configurado no arquivo .env.local' },
        { status: 500 }
      );
    }

    if (!labels || !Array.isArray(labels) || labels.length === 0) {
      return Response.json(
        { error: 'Nenhuma etiqueta recebida.' },
        { status: 400 }
      );
    }

    // Gera o ZPL completo de todas as etiquetas concatenado
    const ZPL_COMMANDS = labels.map(label => gerarZPL(label)).join('');

    // Envia via TCP Socket diretamente para a Zebra (porta 9100)
    await enviarParaZebra(ZPL_COMMANDS, printerIp, printerPort);

    return Response.json({
      success: true,
      message: `${labels.length} etiqueta(s) enviadas para ${printerIp}:${printerPort}`
    });

  } catch (error) {
    return Response.json(
      { error: 'Erro de impressão: ' + error.message },
      { status: 500 }
    );
  }
}

// ─── Gerador ZPL ─────────────────────────────────────────────────────────────
// Layout baseado na referência visual:
// ┌─────────────────────────────────────────────────────────────┐
// │  [QR CODE]                                         [SIGLA] │ (metade superior)
// ├─────────────────────────────────────────────────────────────┤
// │                     DETALHES                               │ (header invertido)
// ├─────────────────┬──────────────────┬────────────────────────┤
// │ SIGLA           │ LOTE             │ POSIÇÃO                │
// ├─────────────────┼──────────────────┼────────────────────────┤
// │ {sigla}         │ {lote}           │ {posicao}              │
// └─────────────────┴──────────────────┴────────────────────────┘
function gerarZPL(label) {
  const remessa = label.remessa || '';
  const sigla   = label.sigla   || '';
  const items   = label.items   || [];

  // ── Posicionamentos da metade superior ───────────────────────────────────
  const QR_X    = 20;
  const QR_Y    = 15;
  const QR_SIZE = 5;    // Tamanho 5 ≈ 120x120 dots

  // Badge da Sigla: tamanho aumentado para igualar ao QR Code (~120x120)
  const BADGE_W  = 120;
  const BADGE_H  = 120;
  const BADGE_X  = LABEL_WIDTH - BADGE_W - 18;
  const BADGE_Y  = 15;

  // ── Posicionamentos da tabela (metade inferior) ───────────────────────────
  const TABLE_Y        = 200;  // linha divisória superior da tabela (movida mais para baixo)
  const DATA_H         = 40;   // altura de cada linha de dados (mais espaço já que removemos o cabeçalho)
  const TABLE_LEFT     = 1;
  const TABLE_RIGHT    = LABEL_WIDTH - 1;
  const TABLE_W        = TABLE_RIGHT - TABLE_LEFT;
  
  // Altura dinâmica da tabela (não imprime linhas vazias)
  const TABLE_HEIGHT = (items.length * DATA_H);

  // Divisores das 3 colunas (em X absoluto)
  const COL1_END = 420;  // SIGLA: 0 → 420 (~52% da largura)
  const COL2_END = 610;  // LOTE: 420 → 610 (~24%)
  //                       POSIÇÃO: 610 → 800 (~24%)

  let zpl = `^XA\n`;
  zpl += `^PW${LABEL_WIDTH}\n`;
  zpl += `^MNY\n`;   // Media Tracking: Non-continuous (Web/Gap) -> Respeita o gap físico de 2mm
  zpl += `^CI28\n`;  // Suporte a caracteres UTF-8 / latinos (ç, ã, etc.)

  // ── QR Code ──────────────────────────────────────────────────────────────
  zpl += `^FO${QR_X},${QR_Y}^BQN,2,${QR_SIZE}^FDQA,${remessa}^FS\n`;
  
  // ── Texto REMESSA ao centro entre o Topo e a Tabela ──────────────────────
  const remText = String(remessa);
  let remFontSize = 70;
  if (remText.length > 8) remFontSize = 55;
  if (remText.length > 12) remFontSize = 40;
  // Box estendido por toda a largura para garantir centralização perfeita
  zpl += `^FO0,115^FB${LABEL_WIDTH},1,0,C^A0N,${remFontSize},${remFontSize}^FD${remText}^FS\n`;

  // ── Badges Sigla (retângulos preenchidos, texto invertido) ───────────────────
  const siglas = label.siglas || [];
  
  if (siglas.length === 1) {
    // Uma sigla só -> Box grande (120x120)
    const sigText = String(siglas[0]);
    let siglaFont = 65;
    if (sigText.length > 3) siglaFont = 45;
    if (sigText.length > 5) siglaFont = 30;
    
    zpl += `^FO${BADGE_X},${BADGE_Y}^GB${BADGE_W},${BADGE_H},${BADGE_H}^FS\n`;
    zpl += `^FO${BADGE_X},${BADGE_Y + (BADGE_H/2 - siglaFont/2)}^FB${BADGE_W},1,0,C^A0N,${siglaFont},${siglaFont}^FR^FD${sigText}^FS\n`;
  } else if (siglas.length > 1) {
    // Várias siglas -> Caixas menores separadas
    let currentX = LABEL_WIDTH - 18;
    const badgeH = 80;
    
    // Inverte para renderizar da direita para a esquerda
    [...siglas].reverse().forEach(sigText => {
      const textLen = String(sigText).length;
      let badgeFont = 40;
      let badgeW = Math.max(70, textLen * 25 + 20); // largura responsiva baseada nos caracteres
      
      currentX -= badgeW;
      
      zpl += `^FO${currentX},${BADGE_Y + 10}^GB${badgeW},${badgeH},${badgeH}^FS\n`;
      zpl += `^FO${currentX},${BADGE_Y + 10 + (badgeH/2 - badgeFont/2)}^FB${badgeW},1,0,C^A0N,${badgeFont},${badgeFont}^FR^FD${sigText}^FS\n`;
      
      currentX -= 10; // gap entre badges
    });
  }

  // ── Linha divisória superior da tabela ────────────────────────────────────
  zpl += `^FO${TABLE_LEFT},${TABLE_Y}^GB${TABLE_W},3,3^FS\n`;

  // ── Separadores verticais das colunas (apenas até a altura dos itens) ────
  const SEP_TOP    = TABLE_Y;
  const SEP_HEIGHT = (items.length * DATA_H);
  zpl += `^FO${COL1_END},${SEP_TOP}^GB2,${SEP_HEIGHT},2^FS\n`;
  zpl += `^FO${COL2_END},${SEP_TOP}^GB2,${SEP_HEIGHT},2^FS\n`;

  // ── Borda esquerda e direita da tabela (apenas até a altura dos itens) ────
  zpl += `^FO${TABLE_LEFT},${TABLE_Y}^GB2,${TABLE_HEIGHT},2^FS\n`;
  zpl += `^FO${TABLE_RIGHT},${TABLE_Y}^GB2,${TABLE_HEIGHT},2^FS\n`;

  // ── Dados (uma linha por item, máx 5) ────────────────────────────────────
  let dataY = TABLE_Y;
  items.forEach((item, idy) => {
    // SIGLA/DESCRIÇÃO na coluna 1
    const descText = String(item.descricao || '').substring(0, 32);
    zpl += `^FO${TABLE_LEFT + 8},${dataY + 8}^A0N,30,30^FD${descText}^FS\n`;

    // LOTE na coluna 2
    const loteText = String(item.lote || '');
    zpl += `^FO${COL1_END + 10},${dataY + 8}^A0N,30,30^FD${loteText}^FS\n`;

    // POSIÇÃO na coluna 3
    zpl += `^FO${COL2_END + 10},${dataY + 8}^A0N,30,30^FD${item.posicao}^FS\n`;

    // Linha separadora entre registros (exceto na última linha)
    dataY += DATA_H;
    if (idy < items.length - 1) {
      zpl += `^FO${TABLE_LEFT},${dataY}^GB${TABLE_W},1,1^FS\n`;
    }
  });

  // ── Borda inferior da tabela (fecha a tabela exatamente onde terminam os dados)
  zpl += `^FO${TABLE_LEFT},${TABLE_Y + TABLE_HEIGHT}^GB${TABLE_W},2,2^FS\n`;

  zpl += `^XZ\n`;
  return zpl;
}

// ─── Envio TCP Socket ─────────────────────────────────────────────────────────
function enviarParaZebra(zpl, ip, porta) {
  return new Promise((resolve, reject) => {
    const client  = new net.Socket();
    let encerrado = false;

    client.setTimeout(8000);

    client.on('timeout', () => {
      if (!encerrado) {
        encerrado = true;
        client.destroy();
        reject(new Error(`Timeout: impressora ${ip}:${porta} não respondeu em 8s. Verifique se está ligada e acessível na rede.`));
      }
    });

    client.on('error', (err) => {
      if (!encerrado) {
        encerrado = true;
        reject(new Error(`Falha ao conectar em ${ip}:${porta} — ${err.message}`));
      }
    });

    client.connect(porta, ip, () => {
      client.write(Buffer.from(zpl, 'utf8'), () => {
        if (!encerrado) {
          encerrado = true;
          client.destroy();
          resolve();
        }
      });
    });
  });
}
