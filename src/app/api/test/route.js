export const runtime = 'nodejs';

export async function GET() {
  const printerIp   = process.env.PRINTER_IP;
  const printerPort = process.env.PRINTER_PORT;

  return Response.json({
    status: 'API funcionando!',
    runtime: 'nodejs',
    printerIp:   printerIp   || 'NÃO CONFIGURADO',
    printerPort: printerPort || 'NÃO CONFIGURADO',
    metodo: 'TCP Socket direto (net.Socket)',
    timestamp: new Date().toISOString()
  });
}
