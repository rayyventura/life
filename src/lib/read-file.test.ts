import JSZip from "jszip"
import { expect, it, vi } from "vitest"
import { fileType } from "./file-types"
import { MAX_READ_LENGTH, readFileText } from "./read-file"

const read = (name: string, bytes: Uint8Array | string, type = "") =>
  readFileText(typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes, fileType(name, type)!)

const PDF = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 100]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length 44>>stream
BT /F1 18 Tf 20 50 Td (Sample lease) Tj ET  
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Root 1 0 R>>`

it("reads PDF, Word and text files", async () => {
  expect(await read("a.pdf", PDF)).toBe("Sample lease")

  const zip = new JSZip()
  zip.file("[Content_Types].xml", `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`)
  zip.file("_rels/.rels", `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`)
  zip.file("word/document.xml", `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Sample letter</w:t></w:r></w:p></w:body></w:document>`)
  expect(await read("a.docx", await zip.generateAsync({ type: "uint8array" }))).toBe("Sample letter")

  expect(await read("a.csv", "day,km\nMon,5")).toBe("day,km\nMon,5")
})

it("reads only the start of a long file, and says so", async () => {
  const text = await read("a.txt", "x".repeat(MAX_READ_LENGTH + 1))
  expect(text).toContain("Only the start was read")
})

it("gives null for a file it can't read", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {})
  expect(await read("a.pdf", "not a pdf")).toBeNull()
  expect(await read("a.docx", "not a zip")).toBeNull()
  expect(await read("a.txt", "  ")).toBeNull()
  expect(await read("a.heic", "x", "image/heic")).toBeNull()
})
