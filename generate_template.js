const xlsx = require('xlsx');

const workbook = xlsx.utils.book_new();

const templateData = [
  { "COD_BARRA/REMESSA": '84212703', "POSIÇÃO": '44-010-20', "sigla": 'FVG', "LOTE": '2510505' },
  { "COD_BARRA/REMESSA": '99887766', "POSIÇÃO": '55-020-10', "sigla": 'LEO', "LOTE": '2402365' },
  { "COD_BARRA/REMESSA": '12345678', "POSIÇÃO": 'ABC-999-01', "sigla": 'SID', "LOTE": '2517894' },
  { "COD_BARRA/REMESSA": '2041995', "POSIÇÃO": '49-024-40', "sigla": 'IK', "LOTE": '2510696' }
];

const worksheet = xlsx.utils.json_to_sheet(templateData);

xlsx.utils.book_append_sheet(workbook, worksheet, 'Etiquetas');

xlsx.writeFile(workbook, 'modelo_etiquetas.xlsx');
console.log('modelo_etiquetas.xlsx gerado com sucesso!');
