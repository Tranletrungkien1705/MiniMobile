using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.EntityFrameworkCore;
using MiniMobile.Models;
using MiniMobile.Services;

namespace MiniMobile.Data;

/// <summary>Vi phạm luật nghiệp vụ; mã lỗi chính là câu tiếng Việt cho người dùng.</summary>
public sealed class MobileRuleException(string message) : HtcMobileException(message);

/// <summary>Ghi lần lượt từng yêu cầu (chống bấm đúp, trùng số chứng từ) và trả lỗi luật thành 400.</summary>
// shortcut: khóa trong một tiến trình, khi chạy nhiều bản song song thì chuyển sang khóa ở cơ sở dữ liệu
public sealed class MobileRuleFilter : IAsyncActionFilter, IExceptionFilter
{
    private static readonly SemaphoreSlim Writer = new(1, 1);

    public async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
    {
        var request = context.HttpContext.Request;
        // gw-proxy gọi lại chính máy chủ này, giữ khóa sẽ tự khóa mình.
        if (HttpMethods.IsGet(request.Method) || request.Path.StartsWithSegments("/api/ops/gw-proxy"))
        {
            await next();
            return;
        }
        await Writer.WaitAsync(context.HttpContext.RequestAborted);
        try { await next(); }
        finally { Writer.Release(); }
    }

    public void OnException(ExceptionContext context)
    {
        if (context.Exception is not MobileRuleException ex) return;
        context.Result = new BadRequestObjectResult(new { error = ex.Message });
        context.ExceptionHandled = true;
    }
}

/// <summary>Luật tiền, điểm và trạng thái chứng từ. Gọi ở SaveChanges nên màn hình, API và trợ lý AI đi qua một chỗ.</summary>
public static class MobileRules
{
    private static void Need(bool ok, string message)
    {
        if (!ok) throw new MobileRuleException(message);
    }

    /// <summary>Số chứng từ kế tiếp chưa ai dùng, kể cả khi đã có dòng bị xóa.</summary>
    public static async Task<string> FreeNoAsync(IQueryable<string> taken, Func<int, string> format, int start)
    {
        var no = format(start);
        while (await taken.AnyAsync(x => x == no)) no = format(++start);
        return no;
    }

    public static async Task CheckAsync(AppDbContext db, CancellationToken ct)
    {
        db.ChangeTracker.DetectChanges();
        foreach (var entry in db.ChangeTracker.Entries().Where(e => e.State is EntityState.Added or EntityState.Modified or EntityState.Deleted).ToList())
        {
            var gone = entry.State == EntityState.Deleted;
            var fresh = entry.State == EntityState.Added;
            string Was(string property) => fresh ? "" : (entry.Property(property).OriginalValue as string ?? "").ToUpperInvariant();
            void Closed(string property, string what, params string[] final) =>
                Need(!final.Contains(Was(property)), $"{what} đã kết thúc ({Was(property)}), không đổi hoặc xóa được nữa.");

            switch (entry.Entity)
            {
                case SerAppEntity a:
                    Need(!gone || Was(nameof(a.AppStatus)) != "3", $"Lịch hẹn {a.AppNo} đã tiếp nhận vào xưởng, không xóa được.");
                    Need(gone || fresh || Was(nameof(a.AppStatus)) is not ("0" or "3"), $"Lịch hẹn {a.AppNo} đã hủy hoặc đã tiếp nhận, không sửa được.");
                    break;
                case SerRoEntity r when gone:
                    Need(Was(nameof(r.StatusCode)) != "PAID", $"Lệnh {r.RONo} đã thanh toán, không xóa được.");
                    Need(r.LoyaltyPointsEarned == 0, $"Lệnh {r.RONo} đã cộng điểm cho khách. Hãy hủy lệnh để thu hồi điểm.");
                    Need(!await db.SerWarrantyClaims.AnyAsync(w => w.ROID == r.ROID, ct), $"Lệnh {r.RONo} đang có hồ sơ bảo hành hoặc bảo hiểm, không xóa được.");
                    break;
                case SerRoEntity r:
                    Closed(nameof(r.StatusCode), $"Lệnh {r.RONo}", "PAID", "VOIDED");
                    Need(r.Price >= 0 && r.Quantity >= 0 && r.Factor >= 0 && r.VAT is >= 0 and <= 100 && r.InsurancePrice >= 0, "Tiền trên lệnh sửa chữa không được âm và VAT phải từ 0 đến 100%.");
                    Need(r.ExpenseType != "ROINSURANCE" || HtcMobileGuards.CalcCustomerServiceFee(r) >= -1, "Bảo hiểm chi trả không được lớn hơn giá trị lệnh sửa chữa.");
                    if (fresh) Need(!await db.SerRos.AnyAsync(x => x.RONo == r.RONo, ct), $"Số lệnh {r.RONo} đã tồn tại.");
                    break;
                case SerWarrantyClaimEntity w:
                    Closed(nameof(w.Status), $"Hồ sơ {w.ClaimNo}", "SETTLED", "REJECTED");
                    if (gone) break;
                    Need(w.ClaimAmount >= 0 && w.ApprovedAmount >= 0 && w.ApprovedAmount <= w.ClaimAmount, $"Số tiền duyệt phải từ 0 đến {w.ClaimAmount:N0} đ (số tiền yêu cầu).");
                    if (fresh) Need(!await db.SerWarrantyClaims.AnyAsync(x => x.ClaimNo == w.ClaimNo, ct), $"Mã hồ sơ {w.ClaimNo} đã tồn tại.");
                    break;
                case CrdCardEntity c when gone:
                    Need(c.PointAvail <= 0 && c.Balance <= 0 && !await db.CrdCardTransactions.AnyAsync(t => t.CardNo == c.CardNo, ct),
                        $"Thẻ {c.CardNo} còn điểm, còn số dư hoặc đã có giao dịch, không xóa được.");
                    break;
                case CrdCardEntity c:
                    Need(c.PointAvail >= 0 && c.PointsInThePeriod >= 0 && c.Balance >= 0, $"Điểm và số dư của thẻ {c.CardNo} không được âm.");
                    if (fresh) Need(!await db.CrdCards.AnyAsync(x => x.CardNo == c.CardNo, ct), $"Số thẻ {c.CardNo} đã tồn tại.");
                    break;
                case DlsDealCustomerEntity d when fresh:
                    Need(!await db.DlsDealCustomers.AnyAsync(x => x.DealNo == d.DealNo, ct), $"Số hợp đồng {d.DealNo} đã tồn tại.");
                    break;
                case MstProgramEntity p when gone:
                    Need(!await db.CrdCardTransactions.AnyAsync(t => t.PrProgramCode == p.ProgramCode, ct), $"Chương trình {p.ProgramCode} đã có khách sử dụng, hãy ngưng áp dụng thay vì xóa.");
                    break;
                case MstProgramEntity p:
                    Need(string.IsNullOrEmpty(p.EffDateStart) || string.IsNullOrEmpty(p.EffDateEnd) || string.CompareOrdinal(p.EffDateStart, p.EffDateEnd) <= 0, "Ngày kết thúc chương trình phải sau ngày bắt đầu.");
                    if (fresh) Need(!await db.MstPrograms.AnyAsync(x => x.ProgramCode == p.ProgramCode, ct), $"Mã chương trình {p.ProgramCode} đã tồn tại.");
                    break;
                case ReqMemberRegisterEntity q:
                    var before = Was(nameof(q.ReqMemberRegisterStatus));
                    Need(before is not ("FINISH" or "CANCEL" or "REJECT") || (!gone && before == (q.ReqMemberRegisterStatus ?? "").ToUpperInvariant()),
                        $"Hồ sơ hội viên {q.ReqMemberRegisterCodeSys} đã kết thúc ({before}), không đổi trạng thái hoặc xóa được.");
                    break;
                case PushCampaignEntity m:
                    Closed(nameof(m.Status), $"Chiến dịch {m.CampaignCode}", "SENT");
                    break;
                case CrmTestDriveEntity t:
                    Closed(nameof(t.Status), $"Lịch lái thử {t.BookingNo}", "COMPLETED", "CANCELED");
                    break;
                case MobSyncConflictEntity s:
                    Closed(nameof(s.ConflictStatus), $"Xung đột {s.ConflictCode}", "RESOLVED_CLIENT", "RESOLVED_SERVER", "MERGED");
                    break;
                case SerVocTicketEntity v:
                    Closed(nameof(v.Status), $"Khiếu nại {v.TicketNo}", "RESOLVED");
                    break;
                case SysWebhookOutboxEntity o when !fresh && !gone:
                    Need(Was(nameof(o.Status)) != "SENT", $"Sự kiện {o.EventCode} đã đẩy trước đó.");
                    break;
            }
        }
    }
}
