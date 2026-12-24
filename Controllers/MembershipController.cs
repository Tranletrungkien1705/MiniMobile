using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using MiniMobile.Data;
using MiniMobile.Models;
using MiniMobile.Services;

namespace MiniMobile.Controllers;

/// <summary>
/// Port 1:1 từ ERP.HTCMobile.Web/Controllers/MembershipController.cs (2 actions + tra cứu chi tiết).
/// Bảng: Req_MemberRegister + Req_MemberRegisterAttachFile (ID / VEHICLE / OTHER).
/// </summary>
[ApiController]
[Authorize]
[Route("api/[controller]/[action]")]
public class MembershipController(AppDbContext db) : ControllerBase
{
    /// <summary>
    /// POST /api/Membership/ReqMemberRegisterSave
    /// Nguồn: MembershipController.cs:19-118 + HTCMobileTVO.cs:3899-4087.
    /// Side-effect bắt buộc (HTCMobileTVO.cs:3972): ép TradeMarkName = "HYUNDAI".
    /// Lưu đủ 39 cột Req_MemberRegister + 3 danh sách tệp đính kèm.
    /// </summary>
    [HttpPost]
    public async Task<ActionResult<ServiceResultReqMemberRegister<Req_MemberRegisterRT>>> ReqMemberRegisterSave(
        [FromBody] RQ_Req_MemberRegister? input)
    {
        if (input == null) return BadRequest(new { error = "Payload RQ_Req_MemberRegister không được rỗng." });

        Req_MemberRegisterRT? rt = null;
        var errParams = new List<(string, string)>
        {
            ("strControllerName", "ReqMemberRegisterSave"),
            ("dtimeSys", DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss"))
        };

        try
        {
            HtcMobileGuards.CheckGatewayAuthentication_OS(input.GwUserCode, input.GwPassword, errParams);

            var req = input.Req_MemberRegister;
            if (req == null)
                throw new HtcMobileException("ErrERP.HTCMobile.Req_MemberRegister_Null", errParams);

            // HTCMobileTVO.cs:3972 — luôn chuẩn hóa thương hiệu HYUNDAI
            req.TradeMarkName = "HYUNDAI";

            var nowUtc = DateTime.UtcNow.ToString("yyyy-MM-dd HH:mm:ss");
            var dl = string.IsNullOrWhiteSpace(req.DLCodeRegis) ? "HTC" : req.DLCodeRegis.Trim().ToUpperInvariant();
            string codeSys;
            if (string.IsNullOrWhiteSpace(req.ReqMemberRegisterCodeSys))
            {
                var seq = await db.ReqMemberRegisters.AsNoTracking().CountAsync() + 1;
                codeSys = $"RQMEMRGCS.{dl}.{seq:D5}";
                var candidateUpper = codeSys.ToUpperInvariant();
                while (await db.ReqMemberRegisters.AnyAsync(x => x.ReqMemberRegisterCodeSys.ToUpper() == candidateUpper))
                {
                    seq++;
                    codeSys = $"RQMEMRGCS.{dl}.{seq:D5}";
                    candidateUpper = codeSys.ToUpperInvariant();
                }
            }
            else
            {
                codeSys = req.ReqMemberRegisterCodeSys.Trim();
            }
            var codeOs = string.IsNullOrWhiteSpace(req.ReqMemberRegisterCodeOS)
                ? $"MMP{DateTime.Now:yyyyMMddHHmmssff}"
                : req.ReqMemberRegisterCodeOS.Trim();

            var codeSysUpper = codeSys.ToUpperInvariant();
            var entity = await db.ReqMemberRegisters
                .FirstOrDefaultAsync(x => x.ReqMemberRegisterCodeSys.ToUpper() == codeSysUpper);

            if (entity == null)
            {
                entity = new ReqMemberRegisterEntity
                {
                    ReqMemberRegisterCodeSys = codeSys,
                    CreateDTimeUTC = string.IsNullOrWhiteSpace(req.CreateDTimeUTC) ? nowUtc : req.CreateDTimeUTC,
                    CreateBy = string.IsNullOrWhiteSpace(req.CreateBy) ? "SA.OS.HM" : req.CreateBy,
                    FlagIsSyncDMS = string.IsNullOrWhiteSpace(req.FlagIsSyncDMS) ? "0" : req.FlagIsSyncDMS,
                    ReqMemberRegisterStatus = string.IsNullOrWhiteSpace(req.ReqMemberRegisterStatus) ? "PENDING" : req.ReqMemberRegisterStatus.Trim().ToUpperInvariant()
                };
                db.ReqMemberRegisters.Add(entity);
            }

            entity.NetworkID = string.IsNullOrWhiteSpace(req.NetworkID) ? (input.NetworkID ?? "6403834000") : req.NetworkID;
            entity.OrgID = string.IsNullOrWhiteSpace(req.OrgID) ? (input.OrgID ?? "6403834000") : req.OrgID;
            entity.ReqMemberRegisterCode = req.ReqMemberRegisterCode ?? codeSys;
            entity.ReqMemberRegisterCodeOS = codeOs;
            entity.DLCodeRegis = dl;
            entity.RegisterDate = string.IsNullOrWhiteSpace(req.RegisterDate) ? DateTime.Now.ToString("yyyy-MM-dd") : req.RegisterDate;
            entity.VIN = req.VIN;
            entity.CarNo = req.CarNo;
            entity.TradeMarkName = "HYUNDAI";
            entity.ModelName = req.ModelName;
            entity.CustomerName = req.CustomerName;
            entity.CustomerPhoneNo = req.CustomerPhoneNo;
            entity.CustomerDateOfBirth = req.CustomerDateOfBirth;
            entity.CustomerIDNo = req.CustomerIDNo;
            entity.CustomerEmail = req.CustomerEmail;
            entity.CustomerAddress = req.CustomerAddress;
            entity.GenderCode = req.GenderCode;
            entity.GenderName = req.GenderName;
            entity.ProvinceCode = req.ProvinceCode;
            entity.ProvinceName = req.ProvinceName;
            entity.DistrictCode = req.DistrictCode;
            entity.DistrictName = req.DistrictName;
            entity.MemberNoIntro = req.MemberNoIntro;
            if (!string.IsNullOrWhiteSpace(req.FlagIsSyncDMS)) entity.FlagIsSyncDMS = req.FlagIsSyncDMS;
            if (!string.IsNullOrWhiteSpace(req.SyncDMSDTime)) entity.SyncDMSDTime = req.SyncDMSDTime;
            if (!string.IsNullOrWhiteSpace(req.SyncDMSError)) entity.SyncDMSError = req.SyncDMSError;
            entity.LUDTimeUTC = nowUtc;
            entity.LUBy = string.IsNullOrWhiteSpace(req.LUBy) ? "SA.OS.HM" : req.LUBy;
            if (!string.IsNullOrWhiteSpace(req.ApproveDTimeUTC)) entity.ApproveDTimeUTC = req.ApproveDTimeUTC;
            if (!string.IsNullOrWhiteSpace(req.ApproveBy)) entity.ApproveBy = req.ApproveBy;
            if (!string.IsNullOrWhiteSpace(req.CancelDTimeUTC)) entity.CancelDTimeUTC = req.CancelDTimeUTC;
            if (!string.IsNullOrWhiteSpace(req.CancelBy)) entity.CancelBy = req.CancelBy;
            if (!string.IsNullOrWhiteSpace(req.ReqMemberRegisterStatus))
                entity.ReqMemberRegisterStatus = req.ReqMemberRegisterStatus.Trim().ToUpperInvariant();
            entity.Remark = req.Remark;
            entity.LogLUDTimeUTC = nowUtc;
            entity.LogLUBy = string.IsNullOrWhiteSpace(req.LogLUBy) ? "SA.OS.HM" : req.LogLUBy;

            // Lưu lại 3 danh sách tệp đính kèm (ID / VEHICLE / OTHER)
            var oldFiles = await db.ReqMemberRegisterAttachFiles
                .Where(f => f.ReqMemberRegisterCodeSys.ToUpper() == codeSysUpper)
                .ToListAsync();
            if (oldFiles.Count > 0) db.ReqMemberRegisterAttachFiles.RemoveRange(oldFiles);

            void AddFiles(IEnumerable<Req_MemberRegisterAttachFile>? list, string category)
            {
                if (list == null) return;
                int idx = 1;
                foreach (var f in list)
                {
                    db.ReqMemberRegisterAttachFiles.Add(new ReqMemberRegisterAttachFileEntity
                    {
                        ReqMemberRegisterCodeSys = codeSys,
                        AttachCategory = category,
                        Idx = f.Idx > 0 ? f.Idx : idx++,
                        NetworkID = f.NetworkID ?? entity.NetworkID,
                        OrgID = f.OrgID ?? entity.OrgID,
                        FileType = f.FileType,
                        FileName = f.FileName,
                        FilePath = f.FilePath,
                        LogLUDTimeUTC = nowUtc,
                        LogLUBy = f.LogLUBy ?? "SA.OS.HM"
                    });
                }
            }
            AddFiles(input.Lst_Req_MemberRegisterIDAttachFile, "ID");
            AddFiles(input.Lst_Req_MemberRegisterVehicleAttachFile, "VEHICLE");
            AddFiles(input.Lst_Req_MemberRegisterAttachFile, "OTHER");

            await db.SaveChangesAsync();

            rt = new Req_MemberRegisterRT
            {
                ReqMemberRegisterCodeSys = codeSys,
                ReqMemberRegisterCodeOS = codeOs
            };

            return Ok(new ServiceResultReqMemberRegister<Req_MemberRegisterRT>
            {
                Message = "0",
                Req_MemberRegister = rt
            });
        }
        catch (Exception ex)
        {
            return Ok(new ServiceResultReqMemberRegister<Req_MemberRegisterRT>
            {
                Message = HtcMobileGuards.BuildErrorMessage(ex, "ReqMemberRegisterSave", errParams),
                Req_MemberRegister = rt
            });
        }
    }

    /// <summary>
    /// POST /api/Membership/ReqMemberRegisterUpdStatus
    /// Nguồn: MembershipController.cs:120-196 + HTCMobileTVO.cs:4089-4275.
    /// Map trạng thái APPROVE → "Xử lý yêu cầu", CANCEL → "Từ chối YC"; chặn trạng thái ngoài danh mục.
    /// </summary>
    [HttpPost]
    public async Task<ActionResult<ServiceResult<RT_Req_MemberRegister>>> ReqMemberRegisterUpdStatus(
        [FromBody] RQ_Req_MemberRegister? input)
    {
        if (input == null) return BadRequest(new { error = "Payload RQ_Req_MemberRegister không được rỗng." });

        var tid = DateTime.Now.ToString("yyyyMMdd.HHmmss.ffff");
        var rt = new RT_Req_MemberRegister();
        var errParams = new List<(string, string)>
        {
            ("strControllerName", "ReqMemberRegisterUpdStatus"),
            ("dtimeSys", DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss"))
        };

        try
        {
            HtcMobileGuards.CheckGatewayAuthentication_OS(input.GwUserCode, input.GwPassword, errParams);

            var req = input.Req_MemberRegister;
            if (req == null)
                throw new HtcMobileException("HyundaiMe.400", errParams);

            var codeSys = req.ReqMemberRegisterCodeSys?.Trim();
            var codeOs = req.ReqMemberRegisterCodeOS?.Trim();
            var status = req.ReqMemberRegisterStatus?.Trim().ToUpperInvariant() ?? "";

            if (!HtcMobileGuards.ValidMemberRegisterStatuses.Contains(status))
            {
                errParams.Add(("Check.ReqMemberRegisterStatus", status));
                throw new HtcMobileException("HyundaiMe.400", errParams);
            }

            ReqMemberRegisterEntity? entity = null;
            if (!string.IsNullOrEmpty(codeSys))
            {
                var codeSysUpper = codeSys.ToUpperInvariant();
                entity = await db.ReqMemberRegisters.FirstOrDefaultAsync(x => x.ReqMemberRegisterCodeSys.ToUpper() == codeSysUpper);
            }
            if (entity == null && !string.IsNullOrEmpty(codeOs))
            {
                var codeOsUpper = codeOs.ToUpperInvariant();
                entity = await db.ReqMemberRegisters.FirstOrDefaultAsync(x => x.ReqMemberRegisterCodeOS != null && x.ReqMemberRegisterCodeOS.ToUpper() == codeOsUpper);
            }

            if (entity == null)
            {
                errParams.Add(("Check.codeSys", codeSys ?? ""));
                errParams.Add(("Check.codeOs", codeOs ?? ""));
                throw new HtcMobileException("HyundaiMe.404", errParams);
            }

            // HTCMobileTVO.cs:4164-4171 — mô tả đẩy sang webhook HyundaiMe
            var description = status switch
            {
                "APPROVE" => "Xử lý yêu cầu",
                "CANCEL" => "Từ chối YC",
                "REJECT" => "Từ chối YC",
                "FINISH" => "Hoàn thành yêu cầu",
                _ => "Chờ xử lý"
            };

            var nowUtc = DateTime.UtcNow.ToString("yyyy-MM-dd HH:mm:ss");
            entity.ReqMemberRegisterStatus = status;
            entity.Remark = description;
            entity.LUDTimeUTC = nowUtc;
            entity.LogLUDTimeUTC = nowUtc;
            entity.LUBy = string.IsNullOrWhiteSpace(req.LUBy) ? "SA.OS.HM" : req.LUBy;
            if (status == "APPROVE")
            {
                entity.ApproveDTimeUTC = nowUtc;
                entity.ApproveBy = entity.LUBy;
            }
            else if (status is "CANCEL" or "REJECT")
            {
                entity.CancelDTimeUTC = nowUtc;
                entity.CancelBy = entity.LUBy;
            }

            await db.SaveChangesAsync();

            rt.Req_MemberRegister = MapToDto(entity);
            rt.RT_Req_MemberRegister_HyundaiMe = new RT_Req_MemberRegister_HyundaiMe
            {
                code = "0",
                message = description
            };
            rt.c_K_DT_Sys = HtcMobileGuards.BuildSysInfo(tid, "0");

            return Ok(new ServiceResult<RT_Req_MemberRegister>
            {
                Success = true,
                Message = "0",
                Data = rt
            });
        }
        catch (Exception ex)
        {
            var errCode = ex is HtcMobileException hex ? hex.ErrorCode : "ReqMemberRegisterUpdStatus";
            rt.c_K_DT_Sys = HtcMobileGuards.BuildSysInfo(tid, errCode, errParams);
            return Ok(new ServiceResult<RT_Req_MemberRegister>
            {
                Success = false,
                Message = errCode,
                Data = rt,
                Exception = null
            });
        }
    }

    /// <summary>GET /api/Membership/ReqMemberRegister — liệt kê các yêu cầu đăng ký hội viên (phục vụ màn tra cứu).</summary>
    [HttpGet("/api/Membership/ReqMemberRegister")]
    public async Task<IActionResult> ListRegisters([FromQuery] string? q = null, [FromQuery] string? status = null)
    {
        var query = db.ReqMemberRegisters.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(status))
        {
            var statusUpper = status.Trim().ToUpperInvariant();
            query = query.Where(x => x.ReqMemberRegisterStatus != null && x.ReqMemberRegisterStatus.ToUpper() == statusUpper);
        }
        if (!string.IsNullOrWhiteSpace(q))
        {
            var qUpper = q.Trim().ToUpperInvariant();
            query = query.Where(x =>
                x.ReqMemberRegisterCodeSys.ToUpper().Contains(qUpper)
                || (x.CustomerName != null && x.CustomerName.ToUpper().Contains(qUpper))
                || (x.CarNo != null && x.CarNo.ToUpper().Contains(qUpper))
                || (x.VIN != null && x.VIN.ToUpper().Contains(qUpper)));
        }
        var items = await query.AsNoTracking().OrderByDescending(x => x.Id).ToListAsync();
        return Ok(new { itemCount = items.Count, items = items.Select(MapToDto) });
    }

    /// <summary>GET /api/Membership/ReqMemberRegister/{codeSys} — đọc chi tiết 39 cột + 3 nhóm tệp đính kèm (404 nếu không có).</summary>
    [HttpGet("/api/Membership/ReqMemberRegister/{codeSys}")]
    public async Task<IActionResult> GetRegisterByCode(string codeSys)
    {
        if (string.IsNullOrWhiteSpace(codeSys)) return BadRequest(new { error = "codeSys không hợp lệ." });
        var codeSysUpper = codeSys.Trim().ToUpperInvariant();
        var row = await db.ReqMemberRegisters.AsNoTracking()
            .FirstOrDefaultAsync(x => x.ReqMemberRegisterCodeSys.ToUpper() == codeSysUpper);
        if (row == null) return NotFound(new { error = $"Không tìm thấy yêu cầu {codeSys}" });

        var rowCodeSysUpper = row.ReqMemberRegisterCodeSys.ToUpperInvariant();
        var files = await db.ReqMemberRegisterAttachFiles.AsNoTracking()
            .Where(f => f.ReqMemberRegisterCodeSys.ToUpper() == rowCodeSysUpper)
            .OrderBy(f => f.Idx)
            .ToListAsync();

        return Ok(new
        {
            Req_MemberRegister = MapToDto(row),
            Lst_Req_MemberRegisterIDAttachFile = files.Where(f => f.AttachCategory == "ID").Select(MapFile),
            Lst_Req_MemberRegisterVehicleAttachFile = files.Where(f => f.AttachCategory == "VEHICLE").Select(MapFile),
            Lst_Req_MemberRegisterAttachFile = files.Where(f => f.AttachCategory == "OTHER").Select(MapFile)
        });
    }

    /// <summary>POST /api/Membership/ReqMemberRegister/{codeSys}/sync-dms — đánh dấu đồng bộ DMS và phát hành thẻ hội viên Crd_Card nếu chưa có.</summary>
    [HttpPost("/api/Membership/ReqMemberRegister/{codeSys}/sync-dms")]
    public async Task<IActionResult> SyncRegisterToDms(string codeSys)
    {
        if (string.IsNullOrWhiteSpace(codeSys)) return BadRequest(new { error = "codeSys không hợp lệ." });
        var codeSysUpper = codeSys.Trim().ToUpperInvariant();
        var row = await db.ReqMemberRegisters.FirstOrDefaultAsync(x => x.ReqMemberRegisterCodeSys.ToUpper() == codeSysUpper);
        if (row == null) return NotFound(new { error = $"Không tìm thấy yêu cầu {codeSys}" });
        var regStatus = (row.ReqMemberRegisterStatus ?? "").Trim().ToUpperInvariant();
        if (regStatus is "REJECT" or "CANCEL")
            return BadRequest(new { error = $"Không thể đồng bộ DMS cho hồ sơ ở trạng thái {regStatus}." });

        var nowUtc = DateTime.UtcNow.ToString("yyyy-MM-dd HH:mm:ss");
        var nowLocal = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        var card = await EnsureMemberCardForRegistrationAsync(row, nowLocal);

        row.MemberNo = card.MemberNo;
        row.CardNo = card.CardNo;
        row.FlagIsSyncDMS = "1";
        row.SyncDMSDTime = nowUtc;
        row.SyncDMSError = null;
        if (row.ReqMemberRegisterStatus is "PENDING" or "APPROVE" or null or "")
        {
            if (string.IsNullOrWhiteSpace(row.ApproveDTimeUTC))
            {
                row.ApproveDTimeUTC = nowUtc;
                row.ApproveBy = string.IsNullOrWhiteSpace(row.ApproveBy) ? "SA.OS.HM" : row.ApproveBy;
            }
            row.ReqMemberRegisterStatus = "FINISH";
            row.Remark = $"Đã cấp thẻ {card.CardNo}, đánh dấu chuyển DMS";
        }
        row.LUDTimeUTC = nowUtc;
        row.LogLUDTimeUTC = nowUtc;
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã cấp thẻ {card.CardNo} ({card.MemberNo}) và đánh dấu chuyển DMS. App chưa nối DMS thật, cần nhập thẻ bên DMS.", item = MapToDto(row), card });
    }

    private async Task<CrdCardEntity> EnsureMemberCardForRegistrationAsync(ReqMemberRegisterEntity row, string nowLocal)
    {
        CrdCardEntity? existing = null;
        if (!string.IsNullOrWhiteSpace(row.MemberNo))
        {
            var memUpper = row.MemberNo.Trim().ToUpperInvariant();
            existing = await db.CrdCards.FirstOrDefaultAsync(x => x.MemberNo.ToUpper() == memUpper);
        }
        if (existing == null && !string.IsNullOrWhiteSpace(row.VIN))
        {
            var vinUpper = row.VIN.Trim().ToUpperInvariant();
            existing = await db.CrdCards.FirstOrDefaultAsync(x => x.VIN != null && x.VIN.ToUpper() == vinUpper);
        }
        if (existing == null && !string.IsNullOrWhiteSpace(row.CarNo) && !string.IsNullOrWhiteSpace(row.CustomerPhoneNo))
        {
            var plateUpper = row.CarNo.Trim().ToUpperInvariant();
            var phone = row.CustomerPhoneNo.Trim();
            existing = await db.CrdCards.FirstOrDefaultAsync(x =>
                x.PlateNo != null && x.PlateNo.ToUpper() == plateUpper && x.CustomerMobile == phone);
        }
        if (existing != null) return existing;

        var seq = await db.CrdCards.AsNoTracking().CountAsync() + 1;
        var year = DateTime.Now.ToString("yyyy");
        var memberNo = $"MEM{year}{seq:D4}";
        while (await db.CrdCards.AnyAsync(x => x.MemberNo == memberNo))
        {
            seq++;
            memberNo = $"MEM{year}{seq:D4}";
        }
        var cardNo = $"HTC-SILV-{seq:D4}";
        while (await db.CrdCards.AnyAsync(x => x.CardNo == cardNo))
        {
            seq++;
            cardNo = $"HTC-SILV-{seq:D4}";
        }

        var modelCode = InferModelCode(row.ModelName);
        var dealerCode = string.IsNullOrWhiteSpace(row.DLCodeRegis) ? "HTC.HN01" : row.DLCodeRegis.Trim();
        var regDate = string.IsNullOrWhiteSpace(row.RegisterDate) ? DateTime.Now.ToString("yyyy-MM-dd") : row.RegisterDate.Trim();

        var card = new CrdCardEntity
        {
            MemberNo = memberNo,
            CardNo = cardNo,
            CardType = "SILVER",
            CardTypeName = "Hạng Bạc",
            CardSourceCode = "HYUNDAIME",
            PointsInThePeriod = 100,
            TotalAmountMember = 0,
            TotalSpentAmountMember = 0,
            Balance = 0,
            PointAvail = 100,
            PointTotal = 100,
            AmountChTotal = 100000,
            CustomerCode = $"CUS{1000 + seq}",
            CustomerName = row.CustomerName,
            CustomerIDCardNo = row.CustomerIDNo,
            CustomerGender = string.IsNullOrWhiteSpace(row.GenderCode) ? "M" : row.GenderCode,
            DateOfBirth = row.CustomerDateOfBirth,
            CustomerMobile = row.CustomerPhoneNo,
            CustomerAddress = row.CustomerAddress,
            ProvinceCode = row.ProvinceCode,
            ProvinceName = row.ProvinceName,
            DistrictCode = row.DistrictCode,
            DistrictName = row.DistrictName,
            PlateNo = row.CarNo,
            VIN = row.VIN,
            TradeMarkCode = "HYUNDAI",
            ModelCode = modelCode,
            ModelName = string.IsNullOrWhiteSpace(row.ModelName) ? "Hyundai" : row.ModelName,
            EffDateStart = DateTime.Now.ToString("yyyy-MM-dd"),
            EffDateEnd = DateTime.Now.AddYears(1).ToString("yyyy-MM-dd"),
            CardStatus = "ACTIVE",
            MemberStatus = "ACTIVE",
            DealerCode = dealerCode,
            CreateDateTime = nowLocal,
            LogLUDateTime = nowLocal,
            Remark = $"Cấp thẻ từ hồ sơ ĐK {row.ReqMemberRegisterCodeSys}",
            DeletionStatus = "0",
            RegistrationDate = regDate,
            PointPurchaseAddCar = 0,
            PointBonus = 100,
            QtyVisitAvail = 1
        };
        db.CrdCards.Add(card);

        if (!await db.CrdMembers.AnyAsync(x => x.MemberNo == memberNo))
        {
            db.CrdMembers.Add(new CrdMemberEntity
            {
                MemberNo = memberNo,
                DLCode = dealerCode,
                CardNo = cardNo,
                CardType = "SILVER",
                QtyVisitAvail = 1,
                PointAvail = 100,
                MaxServicesInThePeriod = 2,
                MaxPointsInThePeriod = 600,
                LogLUDateTime = nowLocal
            });
        }

        if (!await db.CrdCardCalcRanks.AnyAsync(x => x.MemberNo == memberNo))
        {
            db.CrdCardCalcRanks.Add(new CrdCardCalcRankEntity
            {
                MemberNo = memberNo,
                CardNo = cardNo,
                CardType = "SILVER",
                CardTypeName = "Hạng Bạc",
                CardSourceCode = "HYUNDAIME",
                PointCardRank = 100,
                QtyVisitAvail = 1,
                EffDateStart = card.EffDateStart,
                EffDateEnd = card.EffDateEnd,
                CardStatus = "ACTIVE",
                MemberStatus = "ACTIVE",
                DLCodeRegis = dealerCode,
                CardTypeUseExpect = "SILVER",
                RankActionType = "KEEP",
                QtyVisitUpBegin = 2,
                PointUpBegin = 600,
                QtyVisitKeepBegin = 1,
                PointKeepBegin = 200,
                LogLUDateTime = nowLocal
            });
        }

        // Tự động thưởng điểm giới thiệu nếu có MemberNoIntro hợp lệ (không tự giới thiệu)
        if (!string.IsNullOrWhiteSpace(row.MemberNoIntro) && !string.Equals(row.MemberNoIntro.Trim(), memberNo, StringComparison.OrdinalIgnoreCase))
        {
            var introKey = row.MemberNoIntro.Trim().ToUpperInvariant();
            var introCard = await db.CrdCards.FirstOrDefaultAsync(c =>
                c.CardStatus == "ACTIVE"
                && (c.MemberNo.ToUpper() == introKey || c.CardNo.ToUpper() == introKey)
                && c.CustomerIDCardNo != row.CustomerIDNo);
            if (introCard != null && !await db.CrdCardTransactions.AnyAsync(t => t.RefCode == row.ReqMemberRegisterCodeSys && t.DealPointType == "INTRODUCTION"))
            {
                const long refBonus = 100;
                introCard.PointAvail += refBonus;
                introCard.PointTotal += refBonus;
                introCard.PointBonus += refBonus;
                introCard.LogLUDateTime = nowLocal;
                var txIdx = await db.CrdCardTransactions.AsNoTracking().CountAsync() + 1;
                db.CrdCardTransactions.Add(new CrdCardTransactionEntity
                {
                    AutoId = $"REF{DateTime.Now:yyyyMMddHHmm}{txIdx:D3}",
                    RefCode = row.ReqMemberRegisterCodeSys,
                    DealPointType = "INTRODUCTION",
                    CardNo = introCard.CardNo,
                    CardType = introCard.CardType,
                    CardTypeName = introCard.CardTypeName,
                    PointChTotal = refBonus,
                    AmountChTotal = refBonus * 1000,
                    CustomerCode = introCard.CustomerCode,
                    CustomerName = introCard.CustomerName,
                    PlateNo = introCard.PlateNo,
                    VIN = introCard.VIN,
                    TradeMarkCode = "HYUNDAI",
                    ModelCode = introCard.ModelCode,
                    ModelName = introCard.ModelName,
                    CreateDateTime = nowLocal,
                    LogLUDateTime = nowLocal,
                    DeletionStatus = "0",
                    DealerCode = introCard.DealerCode,
                    MemberNo = introCard.MemberNo,
                    AmountChAfter = introCard.Balance,
                    PointChRankTotal = refBonus,
                    PointExpiryDTime = DateTime.Now.AddYears(1).ToString("yyyy-MM-dd 23:59:59"),
                    AmountRef = 0
                });
            }
        }

        db.SysWebhookOutboxes.Add(new SysWebhookOutboxEntity
        {
            EventCode = $"OUT-{DateTime.Now:yyyyMMddHHmmss}-{card.MemberNo}",
            EventType = "MEMBERSHIP_FINISH",
            TargetChannel = "HYUNDAIME_PUSH",
            TargetKey = row.ReqMemberRegisterCodeSys,
            PayloadJson = $"{{\"memberNo\":\"{card.MemberNo}\",\"cardNo\":\"{card.CardNo}\"}}",
            Status = "PENDING",
            CreatedAt = nowLocal
        });

        return card;
    }

    private static string InferModelCode(string? modelName)
    {
        if (string.IsNullOrWhiteSpace(modelName)) return "TUCSON";
        var u = modelName.ToUpperInvariant();
        if (u.Contains("SANTA")) return "SANTAFE";
        if (u.Contains("TUCSON")) return "TUCSON";
        if (u.Contains("CRETA")) return "CRETA";
        if (u.Contains("ACCENT")) return "ACCENT";
        if (u.Contains("PALISADE")) return "PALISADE";
        if (u.Contains("IONIQ")) return "IONIQ5";
        if (u.Contains("CUSTIN") || u.Contains("CUSTO")) return "CUSTO";
        if (u.Contains("STARGAZER")) return "STARGAZER";
        if (u.Contains("ELANTRA")) return "ELANTRA";
        return "HYUNDAI";
    }

    /// <summary>DELETE /api/Membership/ReqMemberRegister/{codeSys} — xóa yêu cầu đăng ký hội viên và tệp đính kèm.</summary>
    [HttpDelete("/api/Membership/ReqMemberRegister/{codeSys}")]
    public async Task<IActionResult> DeleteRegister(string codeSys)
    {
        if (string.IsNullOrWhiteSpace(codeSys)) return BadRequest(new { error = "codeSys không hợp lệ." });
        var codeSysUpper = codeSys.Trim().ToUpperInvariant();
        var row = await db.ReqMemberRegisters.FirstOrDefaultAsync(x => x.ReqMemberRegisterCodeSys.ToUpper() == codeSysUpper);
        if (row == null) return NotFound(new { error = $"Không tìm thấy yêu cầu {codeSys}" });

        var files = await db.ReqMemberRegisterAttachFiles
            .Where(f => f.ReqMemberRegisterCodeSys.ToUpper() == codeSysUpper)
            .ToListAsync();
        if (files.Count > 0) db.ReqMemberRegisterAttachFiles.RemoveRange(files);
        db.ReqMemberRegisters.Remove(row);
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã xóa yêu cầu đăng ký hội viên", codeSys = row.ReqMemberRegisterCodeSys });
    }

    private static Req_MemberRegister MapToDto(ReqMemberRegisterEntity e) => new()
    {
        ReqMemberRegisterCodeSys = e.ReqMemberRegisterCodeSys,
        NetworkID = e.NetworkID,
        OrgID = e.OrgID,
        ReqMemberRegisterCode = e.ReqMemberRegisterCode,
        ReqMemberRegisterCodeOS = e.ReqMemberRegisterCodeOS,
        DLCodeRegis = e.DLCodeRegis,
        RegisterDate = e.RegisterDate,
        VIN = e.VIN,
        CarNo = e.CarNo,
        TradeMarkName = e.TradeMarkName,
        ModelName = e.ModelName,
        CustomerName = e.CustomerName,
        CustomerPhoneNo = e.CustomerPhoneNo,
        CustomerDateOfBirth = e.CustomerDateOfBirth,
        CustomerIDNo = e.CustomerIDNo,
        CustomerEmail = e.CustomerEmail,
        CustomerAddress = e.CustomerAddress,
        GenderCode = e.GenderCode,
        GenderName = e.GenderName,
        ProvinceCode = e.ProvinceCode,
        ProvinceName = e.ProvinceName,
        DistrictCode = e.DistrictCode,
        DistrictName = e.DistrictName,
        MemberNoIntro = e.MemberNoIntro,
        FlagIsSyncDMS = e.FlagIsSyncDMS,
        SyncDMSDTime = e.SyncDMSDTime,
        SyncDMSError = e.SyncDMSError,
        CreateDTimeUTC = e.CreateDTimeUTC,
        CreateBy = e.CreateBy,
        LUDTimeUTC = e.LUDTimeUTC,
        LUBy = e.LUBy,
        ApproveDTimeUTC = e.ApproveDTimeUTC,
        ApproveBy = e.ApproveBy,
        CancelDTimeUTC = e.CancelDTimeUTC,
        CancelBy = e.CancelBy,
        ReqMemberRegisterStatus = e.ReqMemberRegisterStatus,
        Remark = e.Remark,
        LogLUDTimeUTC = e.LogLUDTimeUTC,
        LogLUBy = e.LogLUBy,
        MemberNo = e.MemberNo,
        CardNo = e.CardNo
    };

    private static Req_MemberRegisterAttachFile MapFile(ReqMemberRegisterAttachFileEntity f) => new()
    {
        ReqMemberRegisterCodeSys = f.ReqMemberRegisterCodeSys,
        Idx = f.Idx,
        NetworkID = f.NetworkID,
        OrgID = f.OrgID,
        FileType = f.FileType,
        FileName = f.FileName,
        FilePath = f.FilePath,
        LogLUDTimeUTC = f.LogLUDTimeUTC,
        LogLUBy = f.LogLUBy
    };
}
