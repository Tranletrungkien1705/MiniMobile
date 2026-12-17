using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using MiniMobile.Services;

namespace MiniMobile.Controllers;

[ApiController]
[Authorize]
[Route("api/v1/export")]
public class ExportController(IMobileExportService exportSvc) : ControllerBase
{
    [HttpGet("mobile.xlsx")]
    public async Task<IActionResult> ExportExcel()
    {
        var bytes = await exportSvc.ExportExcelAsync();
        return File(bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            $"MiniMobile-BaoCao-{DateTime.Today:yyyyMMdd}.xlsx");
    }

    [HttpGet("mobile.pdf")]
    public async Task<IActionResult> ExportPdf()
    {
        var bytes = await exportSvc.ExportPdfAsync();
        return File(bytes, "application/pdf", $"MiniMobile-BaoCao-{DateTime.Today:yyyyMMdd}.pdf");
    }

    [HttpPost("table.xlsx")]
    public IActionResult ExportTableExcel([FromBody] TableExportRequest? req)
    {
        if (req == null) return BadRequest(new { error = "Cần dữ liệu bảng để xuất Excel." });
        var bytes = exportSvc.ExportTableExcel(req);
        var name = string.IsNullOrWhiteSpace(req.FileName) ? $"MiniMobile-Bang-{DateTime.Today:yyyyMMdd}" : req.FileName.Trim();
        if (!name.EndsWith(".xlsx", StringComparison.OrdinalIgnoreCase)) name += ".xlsx";
        return File(bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", name);
    }

    [HttpPost("table.pdf")]
    public IActionResult ExportTablePdf([FromBody] TableExportRequest? req)
    {
        if (req == null) return BadRequest(new { error = "Cần dữ liệu bảng để xuất PDF." });
        var bytes = exportSvc.ExportTablePdf(req);
        var name = string.IsNullOrWhiteSpace(req.FileName) ? $"MiniMobile-Bang-{DateTime.Today:yyyyMMdd}" : req.FileName.Trim();
        if (!name.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase)) name += ".pdf";
        return File(bytes, "application/pdf", name);
    }
}
