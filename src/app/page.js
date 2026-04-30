"use client";

import { useState } from 'react';
import * as xlsx from 'xlsx';
import QRCode from 'react-qr-code';
import { UploadCloud, Printer, CheckCircle, AlertCircle, Download } from 'lucide-react';

export default function Home() {
  const [labels, setLabels] = useState([]);
  const [status, setStatus] = useState({ type: '', message: '' });
  const [isSending, setIsSending] = useState(false);

  const handleFileUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    setStatus({ type: '', message: '' });
    const reader = new FileReader();

    reader.onload = (evt) => {
      try {
        const bstr = evt.target.result;
        const wb = xlsx.read(bstr, { type: 'binary' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const data = xlsx.utils.sheet_to_json(ws, { raw: false });

        if (data.length === 0) return;

        const getK = (obj, p) => Object.keys(obj).find(k => String(k).toLowerCase().includes(p.toLowerCase()));

        // Agrupamento por código de barra (remessa)
        const groups = {};
        for (const item of data) {
          const cod = item[getK(item, 'cod_barra')] || item[getK(item, 'remessa')];
          if (!cod) continue;

          const sigla = item[getK(item, 'sigla')] || '';

          if (!groups[cod]) {
            groups[cod] = {
              remessa: cod,
              siglaSet: new Set(),
              items: []
            };
          }

          if (sigla) groups[cod].siglaSet.add(sigla);

          groups[cod].items.push({
            descricao: item[getK(item, 'descri')] || item[getK(item, 'produto')] || item[getK(item, 'nome')] || sigla,
            lote: item[getK(item, 'lote')] || '-',
            posicao: item[getK(item, 'posi')] || '-'
          });
        }

        // Quebra de página: Máximo 3 itens por etiqueta para ficar com fonte bem legível
        const maxItems = 5;
        const pagedLabels = [];

        Object.values(groups).forEach(group => {
          const total = group.items.length;
          // Junta as siglas diferentes com uma barra, ex: FVG/FG/GB
          const groupSigla = Array.from(group.siglaSet).join('/');

          for (let i = 0; i < total; i += maxItems) {
            pagedLabels.push({
              remessa: group.remessa,
              siglas: Array.from(group.siglaSet),
              items: group.items.slice(i, i + maxItems)
            });
          }
        });

        if (pagedLabels.length === 0) {
          setStatus({ type: 'error', message: 'Nenhuma coluna válida encontrada (esperado Remessa).' });
        } else {
          setLabels(pagedLabels);
        }
      } catch (err) {
        setStatus({ type: 'error', message: 'Erro ao processar o arquivo Excel.' });
      }
    };
    reader.readAsBinaryString(file);
  };

  const handlePrintZebra = async () => {
    if (labels.length === 0) return;

    setIsSending(true);
    setStatus({ type: '', message: '' });

    try {
      const response = await fetch('/api/print', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ labels })
      });

      const result = await response.json();

      if (!response.ok) throw new Error(result.error || 'Erro interno no servidor.');

      setStatus({ type: 'success', message: `Sucesso! ${labels.length} etiquetas na fila de impressão.` });
    } catch (err) {
      setStatus({ type: 'error', message: err.message });
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="container">
      <header className="header" style={{ marginBottom: "2rem" }}>
        <h1>Zebra ZPL Studio</h1>
        <p>Geração Dinâmica em Lote (QRCode)</p>
      </header>

      <main className="grid-layout">
        <aside className="glass-panel" style={{ alignSelf: "start" }}>

          <div
            className="upload-zone"
            onClick={() => document.getElementById('excel-upload').click()}
            style={{ marginBottom: "2rem" }}
          >
            <UploadCloud size={48} className="upload-icon" />
            <div className="upload-text">Importar Planilha</div>
            <div className="upload-subtext">Clique para buscar .xlsx ou .csv</div>
            <input
              id="excel-upload"
              type="file"
              accept=".xlsx,.xls,.csv"
              style={{ display: 'none' }}
              onChange={handleFileUpload}
            />
          </div>

          <a href="/modelo_etiquetas.xlsx" style={{ textAlign: 'center', display: 'block', marginTop: '1rem', color: 'var(--accent)', fontSize: '0.85rem', textDecoration: 'none' }}>
            <Download size={14} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '4px' }} />
            Baixar Planilha Modelo
          </a>

          {(status.message) && (
            <div style={{ marginTop: "2rem" }} className={`status-message active ${status.type === 'error' ? 'is-error' : 'is-success'}`}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.2rem" }}>
                {status.type === 'error' ? <AlertCircle size={18} /> : <CheckCircle size={18} />}
                <strong>{status.type === 'error' ? 'Erro' : 'Sucesso'}</strong>
              </div>
              {status.message}
            </div>
          )}

          <div style={{ marginTop: "2rem" }}>
            <button
              className={`btn ${labels.length > 0 ? 'success' : ''}`}
              disabled={labels.length === 0 || isSending}
              onClick={handlePrintZebra}
            >
              <Printer size={20} />
              {isSending ? 'Comunicando...' : `Imprimir via ZPL (${labels.length} etqs)`}
            </button>
            <p style={{ textAlign: 'center', fontSize: '0.75rem', marginTop: '0.75rem', color: 'var(--text-muted)' }}>
              Configuração de Caminho de Rede oculta no arquivo .env
            </p>
          </div>
        </aside>

        <section className="glass-panel" style={{ display: "flex", flexDirection: "column" }}>
          <h2 style={{ marginBottom: "1.5rem" }}>
            Prévia de Impressão ({labels.length})
          </h2>

          {/* gap: 8px ≈ 2mm visual entre etiquetas */}
          <div className="labels-preview" style={{ gridTemplateColumns: '1fr', gap: '8px' }}>
            {labels.length === 0 ? (
              <div style={{ textAlign: "center", padding: "3rem", color: "var(--text-muted)" }}>
                Nenhuma etiqueta agrupada para exibir.<br />Faça o upload do Excel primeiro.
              </div>
            ) : (
              labels.map((lbl, idx) => (
                /* Card proporção 100mm x 50mm (2:1 landscape) */
                <div key={idx} style={{
                  background: 'white',
                  borderRadius: '2px',
                  overflow: 'hidden',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.18)',
                  width: '100mm',
                  height: '50mm',
                  margin: '0 auto',
                  display: 'flex',
                  flexDirection: 'column',
                  fontFamily: 'Arial, sans-serif',
                  color: '#000',
                  border: '1px solid #333',
                  padding: '2mm',
                  boxSizing: 'border-box'
                }}>

                  {/* ── Seção Topo (QR + Badges) ── */}
                  <div style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    width: '100%'
                  }}>
                    {/* QR Code à esquerda */}
                    <div style={{ flexShrink: 0, border: '1px solid #ccc', padding: '2px', background: 'white' }}>
                      <QRCode value={String(lbl.remessa)} size={55} />
                    </div>

                    {/* Badges Sigla — direita */}
                    <div style={{
                      display: 'flex',
                      gap: '4px',
                      flexWrap: 'wrap',
                      justifyContent: 'flex-end',
                      maxWidth: '50%'
                    }}>
                      {lbl.siglas && lbl.siglas.map((sig, sIdx) => {
                        const isSingle = lbl.siglas.length === 1;
                        return (
                          <div key={sIdx} style={{
                            width: isSingle ? '55px' : 'auto',
                            height: isSingle ? '55px' : 'auto',
                            background: '#000',
                            color: 'white',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            borderRadius: '5px',
                            fontWeight: 'bold',
                            fontSize: isSingle ? (String(sig).length > 3 ? '0.9rem' : '1.3rem') : '0.8rem',
                            letterSpacing: '1px',
                            textAlign: 'center',
                            wordBreak: 'break-all',
                            padding: isSingle ? '2px' : '4px 8px'
                          }}>
                            {sig}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* ── Seção Remessa (Meio) ── */}
                  <div style={{
                    textAlign: 'center',
                    fontSize: String(lbl.remessa).length > 10 ? '1.4rem' : '1.8rem',
                    fontFamily: 'monospace',
                    letterSpacing: '2px',
                    fontWeight: 'bold',
                    margin: 'auto 0' // Centraliza verticalmente no espaço disponível
                  }}>
                    {lbl.remessa}
                  </div>

                  {/* ── Seção Tabela (Base) ── */}
                  <div style={{ borderTop: '2px solid #000', display: 'flex', flexDirection: 'column' }}>

                    {/* Sem cabeçalhos: as linhas de dados assumem o espaço total */}

                    {/* Linhas de dados */}
                    <div style={{ flex: 1, overflow: 'hidden' }}>
                      {lbl.items.map((item, idy) => (
                        <div key={idy} style={{
                          display: 'grid', gridTemplateColumns: '52% 24% 24%',
                          borderBottom: idy < lbl.items.length - 1 ? '1px solid #ddd' : 'none',
                          fontSize: '0.75rem',
                        }}>
                          <div style={{ padding: '1px 4px', borderRight: '1px solid #000', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: '600' }}>
                            {item.descricao}
                          </div>
                          <div style={{ padding: '1px 4px', borderRight: '1px solid #000', textAlign: 'center', fontWeight: '500' }}>
                            {item.lote}
                          </div>
                          <div style={{ padding: '1px 4px', textAlign: 'center' }}>
                            {item.posicao}
                          </div>
                        </div>
                      ))}
                    </div>

                  </div>

                </div>
              ))
            )}
          </div>
        </section>
      </main>
    </div>
  );
}

