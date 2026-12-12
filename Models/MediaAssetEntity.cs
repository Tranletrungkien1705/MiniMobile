using System.ComponentModel.DataAnnotations;

namespace MiniMobile.Models;

/// <summary>Lưu trữ tệp hình ảnh trực tiếp trong cơ sở dữ liệu (SQLite/PostgreSQL) để bền vững qua mọi lần khởi động lại container Render.</summary>
public class MediaAssetEntity
{
    [Key]
    public Guid Id { get; set; } = Guid.NewGuid();

    [MaxLength(260)]
    public string FileName { get; set; } = string.Empty;

    [MaxLength(100)]
    public string ContentType { get; set; } = "image/png";

    [MaxLength(600)]
    public string? ExternalUrl { get; set; }

    public byte[] Data { get; set; } = [];

    public long SizeBytes { get; set; }

    [MaxLength(60)]
    public string EntityType { get; set; } = "showroom";

    [MaxLength(100)]
    public string EntityKey { get; set; } = string.Empty;

    [MaxLength(200)]
    public string Title { get; set; } = string.Empty;

    [MaxLength(120)]
    public string UploadedBy { get; set; } = "system";

    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}
