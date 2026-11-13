const xml = (value) =>
  String(value ?? '')
    .replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c],
    )
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
export function monthlyWorkbook(sheets) {
  return (
    '<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Styles><Style ss:ID="Header"><Font ss:Bold="1"/><Interior ss:Color="#EEEEEE" ss:Pattern="Solid"/></Style><Style ss:ID="Money"><NumberFormat ss:Format="0.00"/></Style></Styles>' +
    sheets
      .map(
        (sheet) =>
          `<Worksheet ss:Name="${xml(sheet.name)}"><Table><Column ss:Width="240"/>${sheet.rows
            .map(
              (row, i) =>
                '<Row>' +
                row
                  .map((value) => {
                    const money = typeof value === 'object' && value !== null && 'cents' in value,
                      n = money ? value.cents / 100 : value,
                      numeric = typeof n === 'number' && Number.isFinite(n);
                    return `<Cell${i === 0 ? ' ss:StyleID="Header"' : money ? ' ss:StyleID="Money"' : ''}><Data ss:Type="${numeric ? 'Number' : 'String'}">${xml(n)}</Data></Cell>`;
                  })
                  .join('') +
                '</Row>',
            )
            .join('')}</Table></Worksheet>`,
      )
      .join('') +
    '</Workbook>'
  );
}
