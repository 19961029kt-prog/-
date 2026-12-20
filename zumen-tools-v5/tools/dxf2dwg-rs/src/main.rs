// ダミーのDXFからDWGを作る（検証用）。使い方：dxf2dwg in.dxf out.dwg [AC1015|AC1018|AC1024|AC1027|AC1032]
// dwg2dxf モード：dxf2dwg --read in.dwg out.dxf
// 切り分けモード（DWGを通さない）：dxf2dwg --dxf in.dxf out.dxf … acadrust でDXFを読んでそのままDXFに書く
use acadrust::{DxfReader, DxfWriter, DwgWriter, DxfVersion};
use acadrust::io::dwg::DwgReader;
fn main() -> acadrust::Result<()> {
    let a: Vec<String> = std::env::args().collect();
    if a[1] == "--read" {
        let doc = DwgReader::from_file(&a[2])?.read()?;
        eprintln!("{} entities", doc.entities().count());
        DxfWriter::new(&doc).write_to_file(&a[3])?;
        return Ok(());
    }
    if a[1] == "--dxf" {
        let doc = DxfReader::from_file(&a[2])?.read()?;
        DxfWriter::new(&doc).write_to_file(&a[3])?;
        return Ok(());
    }
    let mut doc = DxfReader::from_file(&a[1])?.read()?;
    let v = a.get(3).map(|s| s.as_str()).unwrap_or("AC1032");
    doc.version = match v { "AC1015" => DxfVersion::AC1015, "AC1018" => DxfVersion::AC1018, "AC1024" => DxfVersion::AC1024, "AC1027" => DxfVersion::AC1027, _ => DxfVersion::AC1032 };
    eprintln!("{} entities -> {}", doc.entities().count(), v);
    DwgWriter::write_to_file(&a[2], &doc)?;
    Ok(())
}
