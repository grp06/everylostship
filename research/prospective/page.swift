import PDFKit
let name = CommandLine.arguments[1] + ".pdf"
let d = PDFDocument(url: URL(fileURLWithPath: name))!
for n in CommandLine.arguments.dropFirst(2) {
 let p = d.page(at:Int(n)! - 1)!
 let image = p.thumbnail(of:NSSize(width:2000,height:2800),for:.mediaBox)
 let bitmap = NSBitmapImageRep(data:image.tiffRepresentation!)!
 let dest = name+n+".png"
 try bitmap.representation(using:.png,properties:[:])!.write(to:URL(fileURLWithPath:dest))
 print(dest)
}
