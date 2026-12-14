import PDFKit
for name in CommandLine.arguments.dropFirst() {
 let d = PDFDocument(url: URL(fileURLWithPath: name))!
 let data = (0..<d.pageCount).map { d.page(at:$0)?.string ?? "" }
 try JSONEncoder().encode(data).write(to:URL(fileURLWithPath:name+".json"))
}
