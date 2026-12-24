using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using MiniMobile.Data;
using MiniMobile.Models;
using VinaCore.Core.Media;

namespace MiniMobile.Controllers;

/// <summary>API tải lên, lưu trữ bền vững trong DB và phục vụ hình ảnh Showroom / Xe 360° / Dịch vụ.</summary>
[ApiController]
[Authorize]
[Route("api/v1/media")]
public class MediaController(AppDbContext db) : ControllerBase
{
    private static readonly HashSet<string> AllowedTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif", "image/svg+xml", "application/pdf", "video/mp4", "video/webm"
    };

    private const long MaxUploadBytes = 5 * 1024 * 1024; // 5 MB

    [HttpGet]
    public async Task<IActionResult> List([FromQuery] string? entityType, [FromQuery] string? entityKey, CancellationToken ct)
    {
        var q = db.MediaAssets.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(entityType))
            q = q.Where(x => x.EntityType == entityType.Trim());
        if (!string.IsNullOrWhiteSpace(entityKey))
            q = q.Where(x => x.EntityKey == entityKey.Trim());

        var items = await q
            .AsNoTracking()
            .OrderByDescending(x => x.CreatedAtUtc)
            .Take(100)
            .Select(x => new
            {
                x.Id, url = !string.IsNullOrWhiteSpace(x.ExternalUrl) ? x.ExternalUrl : $"/api/v1/media/{x.Id}",
                storage = !string.IsNullOrWhiteSpace(x.ExternalUrl) ? "cloudflare-r2" : "db",
                x.FileName, x.ContentType, x.SizeBytes, x.EntityType, x.EntityKey, x.Title, x.UploadedBy, x.CreatedAtUtc
            })
            .ToListAsync(ct);

        return Ok(new { items, total = items.Count });
    }

    [HttpPost("upload")]
    [RequestSizeLimit(MaxUploadBytes + 1024 * 1024)]
    public async Task<IActionResult> Upload(
        IFormFile? file,
        [FromForm] string? entityType,
        [FromForm] string? entityKey,
        [FromForm] string? title,
        CancellationToken ct)
    {
        if (file == null || file.Length == 0)
            return BadRequest(new { error = "Vui lòng chọn tệp để tải lên." });

        if (file.Length > MaxUploadBytes)
            return BadRequest(new { error = "Tệp vượt quá giới hạn 5 MB." });

        var contentType = string.IsNullOrWhiteSpace(file.ContentType) ? "image/png" : file.ContentType.Trim();
        if (!AllowedTypes.Contains(contentType))
            return BadRequest(new { error = "Chỉ nhận ảnh PNG, JPG, WEBP, GIF, SVG, tệp PDF hoặc video MP4, WebM." });

        using var ms = new MemoryStream();
        await file.CopyToAsync(ms, ct);
        var bytes = ms.ToArray();

        var actor = User.FindFirstValue("email")
            ?? User.FindFirstValue("name")
            ?? User.Identity?.Name
            ?? "operator";

        var safeName = Path.GetFileName(file.FileName);
        var etype = string.IsNullOrWhiteSpace(entityType) ? "showroom" : entityType.Trim();
        var ekey = string.IsNullOrWhiteSpace(entityKey) ? string.Empty : entityKey.Trim();

        var r2 = await CloudflareR2EdgeUploader.TryUploadAsync(bytes, safeName, contentType, "minimobile", etype, ct);
        var asset = new MediaAssetEntity
        {
            FileName = safeName,
            ContentType = contentType,
            ExternalUrl = r2.Ok ? r2.Url : null,
            Data = r2.Ok ? Array.Empty<byte>() : bytes,
            SizeBytes = bytes.LongLength,
            EntityType = etype,
            EntityKey = ekey,
            Title = string.IsNullOrWhiteSpace(title) ? Path.GetFileNameWithoutExtension(file.FileName) : title.Trim(),
            UploadedBy = actor,
            CreatedAtUtc = DateTime.UtcNow
        };

        db.MediaAssets.Add(asset);
        await db.SaveChangesAsync(ct);

        var finalUrl = !string.IsNullOrWhiteSpace(asset.ExternalUrl) ? asset.ExternalUrl : $"/api/v1/media/{asset.Id}";
        return Ok(new
        {
            ok = true,
            id = asset.Id,
            url = finalUrl,
            downloadUrl = !string.IsNullOrWhiteSpace(asset.ExternalUrl)
                ? CloudflareR2EdgeUploader.BuildDownloadUrl(asset.ExternalUrl, asset.FileName)
                : $"/api/v1/media/{asset.Id}",
            storage = !string.IsNullOrWhiteSpace(asset.ExternalUrl) ? "cloudflare-r2" : "db",
            fileName = asset.FileName,
            contentType = asset.ContentType,
            sizeBytes = asset.SizeBytes,
            entityType = asset.EntityType,
            entityKey = asset.EntityKey,
            title = asset.Title
        });
    }

    [HttpGet("{id:guid}")]
    [AllowAnonymous]
    public async Task<IActionResult> GetFile(Guid id, CancellationToken ct)
    {
        var asset = await db.MediaAssets.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id, ct);
        if (asset == null)
            return NotFound(new { error = "Không tìm thấy hình ảnh." });
        if (!string.IsNullOrWhiteSpace(asset.ExternalUrl))
            return Redirect(asset.ExternalUrl);
        if (asset.Data.Length == 0)
            return NotFound(new { error = "Không tìm thấy hình ảnh." });

        Response.Headers.CacheControl = "public, max-age=86400";
        Response.Headers.XContentTypeOptions = "nosniff";
        // SVG do người dùng tải lên có thể chứa mã; mở thẳng tệp cũng không được chạy.
        if (asset.ContentType.Contains("svg", StringComparison.OrdinalIgnoreCase)) Response.Headers.ContentSecurityPolicy = "sandbox; default-src 'none'; style-src 'unsafe-inline'";
        return File(asset.Data, asset.ContentType);
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        var asset = await db.MediaAssets.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (asset == null)
            return NotFound(new { error = "Không tìm thấy hình ảnh." });

        if (!string.IsNullOrWhiteSpace(asset.ExternalUrl))
            await CloudflareR2EdgeUploader.TryDeleteAsync(asset.ExternalUrl, ct);

        db.MediaAssets.Remove(asset);
        await db.SaveChangesAsync(ct);
        return Ok(new { ok = true, id });
    }

    /// <summary>Sinh ảnh minh họa vector sắc nét cho từng dòng xe Hyundai theo mã mẫu xe, màu sơn và góc xoay 360°.</summary>
    [HttpGet("car-svg/{modelCode}")]
    [AllowAnonymous]
    public IActionResult GetCarSvg(string modelCode, [FromQuery] string? color, [FromQuery] int angle = 0)
    {
        var code = (modelCode ?? "HYUNDAI").Trim().ToUpperInvariant();
        var (label, sub, defaultAccent, isEv) = code switch
        {
            "IONIQ5" or "IONIQ6" => ("Hyundai IONIQ 5", "Thuần điện BEV · 0% LPTB", "#38bdf8", true),
            "SANTAFE" => ("Hyundai Santa Fe", "SUV 7 chỗ · Hybrid / Xăng", "#1e3a8a", false),
            "TUCSON" => ("Hyundai Tucson", "SUV Cỡ C · Smartstream", "#0f766e", false),
            "PALISADE" => ("Hyundai Palisade", "SUV Hạng sang 7 chỗ", "#312e81", false),
            "CRETA" => ("Hyundai Creta", "SUV Đô thị B-SUV", "#b91c1c", false),
            "ACCENT" => ("Hyundai Accent", "Sedan Hạng B · Tiết kiệm", "#334155", false),
            "STARGAZER" => ("Hyundai Stargazer X", "MPV Gia đình 7 chỗ", "#475569", false),
            _ => ($"Hyundai {code}", "Showroom Chính hãng VinaCore", "#002c5f", false)
        };

        var paint = ResolvePaintHex(color) ?? defaultAccent;
        var normAngle = ((angle % 360) + 360) % 360;
        var flip = normAngle is >= 90 and < 270 ? "scale(-1,1) translate(-640,0)" : "";

        var svg = $"""
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 340" width="640" height="340">
          <defs>
            <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#001d3d"/>
              <stop offset="55%" stop-color="#003566"/>
              <stop offset="100%" stop-color="#0f172a"/>
            </linearGradient>
            <linearGradient id="body" x1="0" y1="0" x2="1" y2="0.4">
              <stop offset="0%" stop-color="{paint}"/>
              <stop offset="55%" stop-color="{paint}" stop-opacity="0.92"/>
              <stop offset="100%" stop-color="#0f172a"/>
            </linearGradient>
            <linearGradient id="glass" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#bae6fd" stop-opacity="0.85"/>
              <stop offset="100%" stop-color="#0f172a" stop-opacity="0.9"/>
            </linearGradient>
          </defs>
          <rect width="640" height="340" rx="18" fill="url(#bg)"/>
          <ellipse cx="320" cy="272" rx="235" ry="26" fill="#000" opacity="0.42"/>
          <ellipse cx="320" cy="268" rx="215" ry="18" fill="#38bdf8" opacity="0.14"/>
          <g transform="{flip}">
            <path d="M112 224 C116 196 146 178 192 170 L254 126 C276 112 316 108 368 110 L446 122 C474 128 498 152 518 176 L544 192 C554 200 556 220 550 232 L526 238 L122 238 Z" fill="url(#body)" stroke="rgba(255,255,255,0.35)" stroke-width="2"/>
            <path d="M214 168 L266 130 C284 119 318 116 364 118 L434 128 C456 133 474 150 486 168 Z" fill="url(#glass)"/>
            <line x1="340" y1="118" x2="334" y2="168" stroke="rgba(255,255,255,0.35)" stroke-width="3"/>
            <rect x="526" y="196" width="24" height="10" rx="4" fill="#fef08a"/>
            <rect x="116" y="198" width="18" height="9" rx="3" fill="#ef4444"/>
            <circle cx="204" cy="238" r="38" fill="#0f172a" stroke="#94a3b8" stroke-width="4"/>
            <circle cx="204" cy="238" r="21" fill="#e2e8f0"/>
            <circle cx="204" cy="238" r="9" fill="#002c5f"/>
            <circle cx="462" cy="238" r="38" fill="#0f172a" stroke="#94a3b8" stroke-width="4"/>
            <circle cx="462" cy="238" r="21" fill="#e2e8f0"/>
            <circle cx="462" cy="238" r="9" fill="#002c5f"/>
          </g>
          <text x="28" y="42" fill="#ffffff" font-family="Segoe UI, Arial, sans-serif" font-size="22" font-weight="700">{System.Security.SecurityElement.Escape(label)}</text>
          <text x="28" y="66" fill="#93c5fd" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="600">{System.Security.SecurityElement.Escape(sub)}</text>
          <rect x="518" y="22" width="96" height="28" rx="14" fill="rgba(255,255,255,0.14)" stroke="rgba(255,255,255,0.3)"/>
          <text x="566" y="41" text-anchor="middle" fill="#ffffff" font-family="Segoe UI, Arial, sans-serif" font-size="12" font-weight="700">{(isEv ? "BEV · " : "")}{normAngle}°</text>
        </svg>
        """;

        Response.Headers.CacheControl = "public, max-age=86400";
        return Content(svg, "image/svg+xml", Encoding.UTF8);
    }

    private static string? ResolvePaintHex(string? color)
    {
        if (string.IsNullOrWhiteSpace(color)) return null;
        var c = color.Trim().ToLowerInvariant();
        if (c.StartsWith('#') && (c.Length == 4 || c.Length == 7)) return c;
        if (c.Contains("trắng") || c.Contains("white")) return "#e2e8f0";
        if (c.Contains("đen") || c.Contains("black")) return "#1e293b";
        if (c.Contains("đỏ") || c.Contains("red")) return "#b91c1c";
        if (c.Contains("xanh") || c.Contains("blue")) return "#1d4ed8";
        if (c.Contains("bạc") || c.Contains("silver") || c.Contains("xám") || c.Contains("grey") || c.Contains("gray")) return "#64748b";
        if (c.Contains("vàng") || c.Contains("gold") || c.Contains("cát")) return "#b45309";
        return null;
    }
}
