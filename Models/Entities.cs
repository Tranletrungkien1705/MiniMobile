using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace MiniMobile.Models;

// ============================================================================
// TẦNG 1: ENTITIES CSDL (EF Core SQLite) — port 1:1 từ 2019.3.HTC.TV.MobileApp
// Đủ 100% bảng/cột nghiệp vụ cho 4 Controller (23 actions):
//   1. AppointmentServiceController.cs (Ser_App)
//   2. MembershipController.cs (Req_MemberRegister + 3 bảng đính kèm)
//   3. HTCReportController.cs (Dls_DealCustomer, Ser_RO, Crd_Card, Mst_CardType,
//      Crd_CardTransaction, Mst_Program, Crd_Member, Crd_MemberDiscountTransaction,
//      Mst_RankPolicy, Crd_Card_CalcRank)
//   4. HtcHmobileController.cs (HTCWeb_News, HTCTablet_News, HTCWeb_LocationDiscount,
//      HTCWeb_PriceOption, HTCWeb_Product, HTCWeb_Property, HTCWeb_Version,
//      HTCWeb_Spec, HTCWeb_SpecDetail, HTCWeb_Color)
// ============================================================================

/// <summary>Lịch hẹn dịch vụ (AppointmentServiceController — Ser_App, nguồn: DMSSV_GetServiceApp + CreateServiceAppInput + BizCarSv.TVO.cs).</summary>
[Table("Ser_App")]
public class SerAppEntity
{
    [Key] public int Id { get; set; }
    /// <summary>Mã phiếu hẹn nội bộ (ro.AppID → AppCode).</summary>
    public string AppCode { get; set; } = "";
    /// <summary>Số phiếu hẹn hiển thị (vd: HTC.HN01-260929001).</summary>
    public string AppNo { get; set; } = "";
    /// <summary>Trạng thái lịch hẹn: '1' = Chờ xác nhận (mặc định tạo mới), '2' = Đã xác nhận (ServiceApp_Get chỉ trả '2').</summary>
    public string AppStatus { get; set; } = "1";
    /// <summary>Nguồn tạo lịch hẹn (fix cứng 'HYUNDAIME' ở BizCarSv.TVO.cs:2429).</summary>
    public string Source { get; set; } = "HYUNDAIME";
    /// <summary>Mã khách hàng (cus.CusID).</summary>
    public string? CustomerCode { get; set; }
    /// <summary>Tên khách hàng.</summary>
    public string? CustomerName { get; set; }
    /// <summary>Số điện thoại khách hàng.</summary>
    public string? CustomerMobile { get; set; }
    /// <summary>CMND/CCCD khách hàng.</summary>
    public string? CustomerIDCardNo { get; set; }
    /// <summary>Địa chỉ khách hàng.</summary>
    public string? CustomerAddress { get; set; }
    /// <summary>Biển số xe.</summary>
    public string? PlateNo { get; set; }
    /// <summary>Số khung (car.FrameNo → VIN).</summary>
    public string? VIN { get; set; }
    /// <summary>Mã hiệu xe (HYUNDAI).</summary>
    public string? TradeMarkCode { get; set; }
    /// <summary>Mã model xe (car.ModelID → ModelCode).</summary>
    public string? ModelCode { get; set; }
    /// <summary>Tên model xe.</summary>
    public string? ModelName { get; set; }
    /// <summary>Ngày hẹn dịch vụ (yyyy-MM-dd hoặc yyyy-MM-dd HH:mm:ss).</summary>
    public string? AppDateTime { get; set; }
    /// <summary>Giờ hẹn dịch vụ (vd: 09:30).</summary>
    public string? AppTime { get; set; }
    /// <summary>Yêu cầu dịch vụ của khách hàng.</summary>
    public string? CusRequest { get; set; }
    /// <summary>Mã cố vấn dịch vụ.</summary>
    public string? CVDVCode { get; set; }
    /// <summary>Tên cố vấn dịch vụ (Sys_User.UserName).</summary>
    public string? CVDVName { get; set; }
    /// <summary>Mã đại lý.</summary>
    public string? DealerCode { get; set; }
    /// <summary>Thời điểm tạo (yyyy-MM-dd HH:mm — không giây theo BizCarSv.TVO.cs:2399).</summary>
    public string? CreateDateTime { get; set; }
    /// <summary>Thời điểm cập nhật cuối (yyyy-MM-dd HH:mm:ss).</summary>
    public string? LogLUDTime { get; set; }
    /// <summary>Số lệnh RO đã chuyển đổi từ lịch hẹn (khóa chống convert trùng).</summary>
    public string? ConvertedRONo { get; set; }
    /// <summary>Lý do hủy / no-show lịch hẹn.</summary>
    public string? CancelReason { get; set; }
    /// <summary>Thời điểm tiếp nhận check-in tại xưởng.</summary>
    public string? CheckedInAt { get; set; }
}

/// <summary>Khách hàng mua xe (HTCReportController.GetCustomersBoughtCar — Dls_DealCustomer, 16 cột).</summary>
[Table("Dls_DealCustomer")]
public class DlsDealCustomerEntity
{
    [Key] public int Id { get; set; }
    /// <summary>Số hợp đồng / phiếu bán xe.</summary>
    public string DealNo { get; set; } = "";
    /// <summary>Mã khách hàng.</summary>
    public string? CustomerCode { get; set; }
    /// <summary>Tên khách hàng.</summary>
    public string? CustomerName { get; set; }
    /// <summary>Số điện thoại khách hàng.</summary>
    public string? CustomerMobile { get; set; }
    /// <summary>Ngày giao dịch bán xe.</summary>
    public string? DealDate { get; set; }
    /// <summary>CMND/CCCD/MST khách hàng.</summary>
    public string? CustomerIDCardNo { get; set; }
    /// <summary>Giới tính khách hàng.</summary>
    public string? CustomerGender { get; set; }
    /// <summary>Địa chỉ khách hàng.</summary>
    public string? CustomerAddress { get; set; }
    /// <summary>Biển số xe.</summary>
    public string? PlateNo { get; set; }
    /// <summary>Số khung VIN.</summary>
    public string? VIN { get; set; }
    /// <summary>Mã thương hiệu.</summary>
    public string? TradeMarkCode { get; set; }
    /// <summary>Mã model.</summary>
    public string? ModelCode { get; set; }
    /// <summary>Tên model.</summary>
    public string? ModelName { get; set; }
    /// <summary>Mã đại lý bán xe.</summary>
    public string? DealerCode { get; set; }
    /// <summary>Ngày giờ tạo bản ghi.</summary>
    public string? CreateDateTime { get; set; }
    /// <summary>Ngày giờ cập nhật cuối.</summary>
    public string? LogLUDateTime { get; set; }
}

/// <summary>Lệnh sửa chữa / Báo giá dịch vụ (HTCReportController: GetCustomersUsedService, GetServiceReminders, GetSerRoService — Ser_RO).</summary>
[Table("Ser_RO")]
public class SerRoEntity
{
    [Key] public int Id { get; set; }
    /// <summary>ID lệnh sửa chữa dạng số (dùng cho Max(ROID) của GetServiceReminders).</summary>
    public long RoNumericId { get; set; }
    /// <summary>ROID dạng chuỗi trả về DTO.</summary>
    public string ROID { get; set; } = "";
    /// <summary>Số báo giá / RO gốc (GetSerRoService ghép tiền tố 'BG-').</summary>
    public string RONo { get; set; } = "";
    /// <summary>Mã khách hàng (Ser_Customer.CusID).</summary>
    public string? CustomerCode { get; set; }
    /// <summary>Tên khách hàng.</summary>
    public string? CustomerName { get; set; }
    /// <summary>Số điện thoại.</summary>
    public string? CustomerMobile { get; set; }
    /// <summary>Số CMND/CCCD.</summary>
    public string? CustomerIDCardNo { get; set; }
    /// <summary>Giới tính khách hàng.</summary>
    public string? CustomerGender { get; set; }
    /// <summary>Địa chỉ khách hàng.</summary>
    public string? CustomerAddress { get; set; }
    /// <summary>ID xe (Ser_Car.CarID).</summary>
    public string? CarID { get; set; }
    /// <summary>Biển số xe.</summary>
    public string? PlateNo { get; set; }
    /// <summary>Số khung (FrameNo → VIN).</summary>
    public string? VIN { get; set; }
    /// <summary>Mã thương hiệu.</summary>
    public string? TradeMarkCode { get; set; }
    /// <summary>Mã model.</summary>
    public string? ModelCode { get; set; }
    /// <summary>Tên model.</summary>
    public string? ModelName { get; set; }
    /// <summary>Mã đại lý.</summary>
    public string? DealerCode { get; set; }
    /// <summary>Ngày nhắc bảo dưỡng (GetServiceReminders khớp đúng ngày yyyy-MM-dd).</summary>
    public string? ReminderMaintanceDate { get; set; }
    /// <summary>Ngày giờ tiếp nhận xe (CheckInDate).</summary>
    public string? CheckInDateTime { get; set; }
    /// <summary>Ngày giờ giao xe thực tế (ActualDeliveryDate).</summary>
    public string? ActualDeliveryDate { get; set; }
    /// <summary>Ngày giờ giao xe dự kiến (PlanedDeliveryDate).</summary>
    public string? PlanedDeliveryDateTime { get; set; }
    /// <summary>Mã trạng thái RO (CRE, PRT, HRO, INGA, RPRD, CEND, FNS).</summary>
    public string? StatusCode { get; set; }
    /// <summary>Cờ tạm dừng sửa chữa.</summary>
    public string? FlagPause { get; set; }
    /// <summary>Yêu cầu khách hàng.</summary>
    public string? CusRequest { get; set; }
    /// <summary>Số KM trên đồng hồ.</summary>
    public string? KM { get; set; }
    /// <summary>Mã người lập RO.</summary>
    public string? CreatorCode { get; set; }
    /// <summary>Tên người lập RO.</summary>
    public string? Creator { get; set; }
    /// <summary>Cờ làm lại sửa chữa ('0' = không làm lại, guard GetCustomersUsedService).</summary>
    public string IsReRepair { get; set; } = "0";
    /// <summary>Loại công việc (BDD, SCC, SCD, SCS — guard GetCustomersUsedService).</summary>
    public string ROType { get; set; } = "BDD";
    /// <summary>Đối tượng thanh toán (ROREPAIR, ROINSURANCE — guard GetCustomersUsedService).</summary>
    public string ExpenseType { get; set; } = "ROREPAIR";
    /// <summary>Đơn giá phụ tùng/công (tính phí phát sinh > 0).</summary>
    public double Price { get; set; }
    /// <summary>Số lượng.</summary>
    public double Quantity { get; set; } = 1;
    /// <summary>Hệ số.</summary>
    public double Factor { get; set; } = 1;
    /// <summary>Thuế VAT (%).</summary>
    public double VAT { get; set; } = 10;
    /// <summary>Phần bảo hiểm chi trả.</summary>
    public double InsurancePrice { get; set; }
    /// <summary>Thời điểm tạo RO.</summary>
    public string? CreateDateTime { get; set; }
    /// <summary>Thời điểm cập nhật cuối RO.</summary>
    public string? LogLUDateTime { get; set; }
    /// <summary>Thời điểm xóa / rollback (nếu có).</summary>
    public string? DeletionTime { get; set; }
    /// <summary>Trạng thái xóa ('0' = hoạt động, '1' = đã rollback/xóa).</summary>
    public string DeletionStatus { get; set; } = "0";
    /// <summary>Số phiếu lịch hẹn gốc (Ser_App.AppNo) nếu chuyển từ đặt hẹn.</summary>
    public string? AppNo { get; set; }
    /// <summary>Phần trăm tiến độ sửa chữa (20..100).</summary>
    public int ProgressPct { get; set; } = 20;
    /// <summary>Thời điểm hoàn tất QC / sẵn sàng giao xe.</summary>
    public string? CompletedAt { get; set; }
    /// <summary>Thời điểm thanh toán &amp; khóa sổ RO.</summary>
    public string? PaidAt { get; set; }
    /// <summary>Số điểm Loyalty đã tự động tích cho khách khi đóng RO.</summary>
    public long LoyaltyPointsEarned { get; set; }
}

/// <summary>Thẻ hội viên &amp; Điểm sắp hết hạn (HTCReportController: GetMembershipCards 39 cột + GetExpirationPoints 9 cột — Crd_Card).</summary>
[Table("Crd_Card")]
public class CrdCardEntity
{
    [Key] public int Id { get; set; }
    /// <summary>Mã hội viên.</summary>
    public string MemberNo { get; set; } = "";
    /// <summary>Số thẻ hội viên.</summary>
    public string CardNo { get; set; } = "";
    /// <summary>Mã hạng thẻ (vd: GOLD, PLATINUM, SILVER).</summary>
    public string? CardType { get; set; }
    /// <summary>Tên hạng thẻ.</summary>
    public string? CardTypeName { get; set; }
    /// <summary>Mã nguồn phát hành thẻ.</summary>
    public string? CardSourceCode { get; set; }
    /// <summary>Điểm xét hạng trong kỳ (PointsInThePeriod / PointCardRank).</summary>
    public double PointsInThePeriod { get; set; }
    /// <summary>Tổng giá trị tích lũy hội viên.</summary>
    public double TotalAmountMember { get; set; }
    /// <summary>Tổng giá trị đã chi tiêu hội viên.</summary>
    public double TotalSpentAmountMember { get; set; }
    /// <summary>Số dư khả dụng.</summary>
    public double Balance { get; set; }
    /// <summary>Điểm khả dụng sắp hết hạn (GetExpirationPoints).</summary>
    public double PointAvail { get; set; }
    /// <summary>Tổng điểm tích lũy (GetExpirationPoints).</summary>
    public double PointTotal { get; set; }
    /// <summary>Tổng giá trị quy đổi tiền sắp hết hạn (GetExpirationPoints).</summary>
    public double AmountChTotal { get; set; }
    /// <summary>Mã khách hàng.</summary>
    public string? CustomerCode { get; set; }
    /// <summary>Tên khách hàng.</summary>
    public string? CustomerName { get; set; }
    /// <summary>CMND/CCCD khách hàng.</summary>
    public string? CustomerIDCardNo { get; set; }
    /// <summary>Giới tính.</summary>
    public string? CustomerGender { get; set; }
    /// <summary>Ngày sinh.</summary>
    public string? DateOfBirth { get; set; }
    /// <summary>Số điện thoại.</summary>
    public string? CustomerMobile { get; set; }
    /// <summary>Địa chỉ nhận thẻ.</summary>
    public string? CustomerAddress { get; set; }
    /// <summary>Mã tỉnh/thành.</summary>
    public string? ProvinceCode { get; set; }
    /// <summary>Tên tỉnh/thành.</summary>
    public string? ProvinceName { get; set; }
    /// <summary>Mã quận/huyện.</summary>
    public string? DistrictCode { get; set; }
    /// <summary>Tên quận/huyện.</summary>
    public string? DistrictName { get; set; }
    /// <summary>Biển số xe.</summary>
    public string? PlateNo { get; set; }
    /// <summary>Số khung VIN.</summary>
    public string? VIN { get; set; }
    /// <summary>Mã thương hiệu.</summary>
    public string? TradeMarkCode { get; set; }
    /// <summary>Mã model.</summary>
    public string? ModelCode { get; set; }
    /// <summary>Tên model.</summary>
    public string? ModelName { get; set; }
    /// <summary>Ngày bắt đầu hiệu lực.</summary>
    public string? EffDateStart { get; set; }
    /// <summary>Ngày hết hiệu lực.</summary>
    public string? EffDateEnd { get; set; }
    /// <summary>Trạng thái thẻ.</summary>
    public string? CardStatus { get; set; }
    /// <summary>Trạng thái hội viên.</summary>
    public string? MemberStatus { get; set; }
    /// <summary>Mã đại lý.</summary>
    public string? DealerCode { get; set; }
    /// <summary>Ngày tạo thẻ.</summary>
    public string? CreateDateTime { get; set; }
    /// <summary>Ngày cập nhật cuối.</summary>
    public string? LogLUDateTime { get; set; }
    /// <summary>Ngày xóa (nếu có).</summary>
    public string? DeletionDateTime { get; set; }
    /// <summary>Ghi chú.</summary>
    public string? Remark { get; set; }
    /// <summary>Trạng thái xóa ('0' = hoạt động).</summary>
    public string? DeletionStatus { get; set; }
    /// <summary>Ngày đăng ký hội viên.</summary>
    public string? RegistrationDate { get; set; }
    /// <summary>Điểm mua thêm xe.</summary>
    public double PointPurchaseAddCar { get; set; }
    /// <summary>Điểm thưởng.</summary>
    public double PointBonus { get; set; }
    /// <summary>Số lượt làm dịch vụ hợp lệ.</summary>
    public double QtyVisitAvail { get; set; }
}

/// <summary>Danh mục hạng thẻ hội viên (HTCReportController.GetMembershipRanks — Mst_CardType, 7 cột).</summary>
[Table("Mst_CardType")]
public class MstCardTypeEntity
{
    [Key] public int Id { get; set; }
    /// <summary>Mã hạng thẻ.</summary>
    public string CardType { get; set; } = "";
    /// <summary>Tên hạng thẻ.</summary>
    public string? CardTypeName { get; set; }
    /// <summary>Ngày giờ tạo.</summary>
    public string? CreateDateTime { get; set; }
    /// <summary>Ngày giờ cập nhật cuối.</summary>
    public string? LogLUDateTime { get; set; }
    /// <summary>Ngày giờ xóa.</summary>
    public string? DeletionDateTime { get; set; }
    /// <summary>Trạng thái xóa ('0' = chưa xóa).</summary>
    public string? DeletionStatus { get; set; }
    /// <summary>Cờ hiệu lực ('1' = đang dùng).</summary>
    public string? FlagActive { get; set; }
}

/// <summary>Lịch sử giao dịch điểm &amp; ưu đãi thẻ (HTCReportController: GetPointsHistory 26 cột + GetUsedBenefitsHistory 21 cột — Crd_CardTransaction).</summary>
[Table("Crd_CardTransaction")]
public class CrdCardTransactionEntity
{
    [Key] public int Id { get; set; }
    /// <summary>Mã giao dịch tự tăng (AutoId).</summary>
    public string AutoId { get; set; } = "";
    /// <summary>Số tham chiếu (RefNo / RefCode).</summary>
    public string? RefCode { get; set; }
    /// <summary>Loại giao dịch điểm (SERVICE, SALES, BIRTHDAY, DISCOUNTRO, PRPROGRAM...).</summary>
    public string? DealPointType { get; set; }
    /// <summary>Số thẻ.</summary>
    public string? CardNo { get; set; }
    /// <summary>Mã hạng thẻ.</summary>
    public string? CardType { get; set; }
    /// <summary>Tên hạng thẻ.</summary>
    public string? CardTypeName { get; set; }
    /// <summary>Tổng điểm biến động (PointChTotal).</summary>
    public long PointChTotal { get; set; }
    /// <summary>Tổng số tiền biến động (AmountChTotal).</summary>
    public double AmountChTotal { get; set; }
    /// <summary>Mã khách hàng.</summary>
    public string? CustomerCode { get; set; }
    /// <summary>Tên khách hàng.</summary>
    public string? CustomerName { get; set; }
    /// <summary>Biển số xe.</summary>
    public string? PlateNo { get; set; }
    /// <summary>Số khung VIN.</summary>
    public string? VIN { get; set; }
    /// <summary>Mã thương hiệu.</summary>
    public string? TradeMarkCode { get; set; }
    /// <summary>Mã model.</summary>
    public string? ModelCode { get; set; }
    /// <summary>Tên model.</summary>
    public string? ModelName { get; set; }
    /// <summary>Ngày giờ tạo.</summary>
    public string? CreateDateTime { get; set; }
    /// <summary>Ngày giờ cập nhật cuối.</summary>
    public string? LogLUDateTime { get; set; }
    /// <summary>Ngày giờ xóa.</summary>
    public string? DeletionDateTime { get; set; }
    /// <summary>Trạng thái xóa ('0' = hoạt động).</summary>
    public string? DeletionStatus { get; set; }
    /// <summary>Mã đại lý.</summary>
    public string? DealerCode { get; set; }
    /// <summary>Email người lập giao dịch.</summary>
    public string? Email { get; set; }
    /// <summary>Mã hội viên.</summary>
    public string? MemberNo { get; set; }
    /// <summary>Giá trị tiêu dùng sau tích điểm.</summary>
    public double AmountChAfter { get; set; }
    /// <summary>Điểm tích xét hạng.</summary>
    public double PointChRankTotal { get; set; }
    /// <summary>Thời điểm hết hạn điểm.</summary>
    public string? PointExpiryDTime { get; set; }
    /// <summary>Doanh thu xét hạng (giao dịch chiết khấu = 0).</summary>
    public double AmountRef { get; set; }
    /// <summary>Tiền chiết khấu (giao dịch điểm = 0, DealPointType = DISCOUNTRO).</summary>
    public double DiscountAmount { get; set; }
    // --- Các cột cho GetUsedBenefitsHistory ---
    /// <summary>Mã chương trình ưu đãi.</summary>
    public string? PrProgramCode { get; set; }
    /// <summary>Tên chương trình ưu đãi.</summary>
    public string? PrProgramName { get; set; }
    /// <summary>Tổng suất ưu đãi theo hạng.</summary>
    public long Qty { get; set; }
    /// <summary>Số lượt ưu đãi đã sử dụng (guard GetUsedBenefitsHistory: QtyPrUsed > 0).</summary>
    public long QtyPrUsed { get; set; }
    /// <summary>Số lượt quyền lợi đã dùng.</summary>
    public long QtyBenefitUsed { get; set; }
    /// <summary>Thời điểm sử dụng ưu đãi.</summary>
    public string? UsePrmDTime { get; set; }
}

/// <summary>Chương trình ưu đãi &amp; quy đổi điểm theo hạng thẻ (HTCReportController.GetBenefits — Mst_Program, 22 cột).</summary>
[Table("Mst_Program")]
public class MstProgramEntity
{
    [Key] public int Id { get; set; }
    /// <summary>Mã chương trình / chính sách.</summary>
    public string ProgramCode { get; set; } = "";
    /// <summary>Tên chương trình.</summary>
    public string? ProgramName { get; set; }
    /// <summary>Mô tả chương trình.</summary>
    public string? ProgramDesc { get; set; }
    /// <summary>Loại tích điểm (BIRTHDAY, INTRODUCTION, SALES, PRPROGRAM, SERVICE).</summary>
    public string? DealPointType { get; set; }
    /// <summary>Hạng thẻ áp dụng.</summary>
    public string? CardType { get; set; }
    /// <summary>Loại chương trình (BIRTHDAY, INTRODUCTION, BUYCARADD, BUYCARNEW, PRPROGRAM, SERVICE).</summary>
    public string? ProgramType { get; set; }
    /// <summary>Số lượt ưu đãi.</summary>
    public long Qty { get; set; }
    /// <summary>Số điểm tặng.</summary>
    public long Point { get; set; }
    /// <summary>Đơn vị quy đổi tiền (Mst_Param UNITPOINTTOMONEY).</summary>
    public double AmountUnit { get; set; }
    /// <summary>Ngày bắt đầu hiệu lực.</summary>
    public string? EffDateStart { get; set; }
    /// <summary>Ngày kết thúc hiệu lực.</summary>
    public string? EffDateEnd { get; set; }
    /// <summary>Cờ hiệu lực ('1'/'0').</summary>
    public string? FlagActive { get; set; }
    /// <summary>Mã đại lý.</summary>
    public string? DealerCode { get; set; }
    /// <summary>Trạng thái xóa ('0' = hoạt động, '1' = phiên bản cũ thay thế).</summary>
    public string? DeletionStatus { get; set; }
    /// <summary>Ngày tạo.</summary>
    public string? CreateDateTime { get; set; }
    /// <summary>Ngày cập nhật cuối.</summary>
    public string? LogLUDateTime { get; set; }
    /// <summary>Ngày xóa.</summary>
    public string? DeletionDateTime { get; set; }
    /// <summary>Tỷ lệ quy đổi điểm (công thức Round(Point / AmountUnit, 2) hoặc ConvertPoint/ConvertValue).</summary>
    public double PointRatio { get; set; }
    /// <summary>% chiết khấu theo hạng thẻ (chính sách dịch vụ).</summary>
    public double DiscountRate { get; set; }
    /// <summary>Đơn vị của số lượng ưu đãi (vd: 'Lần').</summary>
    public string? Unit { get; set; }
    /// <summary>Số ngày hiệu lực voucher sinh nhật (nhóm BIRTHDAY > 0, còn lại 0).</summary>
    public long VoucherExpireDays { get; set; }
    /// <summary>Mã dòng xe áp dụng.</summary>
    public decimal BudgetCapVnd { get; set; }
    public decimal BudgetUsedVnd { get; set; }
    public string? ModelCode { get; set; }
}

/// <summary>Điều kiện nâng hạng thẻ hội viên (HTCReportController.GetUpgradeCardConditions — Crd_Member, 9 cột).</summary>
[Table("Crd_Member")]
public class CrdMemberEntity
{
    [Key] public int Id { get; set; }
    /// <summary>Mã hội viên.</summary>
    public string MemberNo { get; set; } = "";
    /// <summary>Mã đại lý quản lý.</summary>
    public string? DLCode { get; set; }
    /// <summary>Số thẻ.</summary>
    public string? CardNo { get; set; }
    /// <summary>Hạng thẻ hiện tại.</summary>
    public string? CardType { get; set; }
    /// <summary>Số lượt dịch vụ hợp lệ hiện có.</summary>
    public double QtyVisitAvail { get; set; }
    /// <summary>Điểm khả dụng hiện có.</summary>
    public double PointAvail { get; set; }
    /// <summary>Số lượt dịch vụ mục tiêu trong kỳ để nâng hạng.</summary>
    public double MaxServicesInThePeriod { get; set; }
    /// <summary>Số điểm mục tiêu trong kỳ để nâng hạng.</summary>
    public double MaxPointsInThePeriod { get; set; }
    /// <summary>Ngày giờ cập nhật cuối.</summary>
    public string? LogLUDateTime { get; set; }
}

/// <summary>Giao dịch chiết khấu hội viên (HTCReportController.GetMemberDiscountTransactions — Crd_MemberDiscountTransaction, 18 cột).</summary>
[Table("Crd_MemberDiscountTransaction")]
public class CrdMemberDiscountTransactionEntity
{
    [Key] public int Id { get; set; }
    /// <summary>Số giao dịch.</summary>
    public string AutoId { get; set; } = "";
    /// <summary>Số tham chiếu (RO/HĐ).</summary>
    public string? RefNo { get; set; }
    /// <summary>Đại lý giao dịch.</summary>
    public string? DLCode { get; set; }
    /// <summary>Mã hội viên.</summary>
    public string? MemberNo { get; set; }
    /// <summary>Mã kỳ xét hạng / Số thẻ.</summary>
    public string? CardNo { get; set; }
    /// <summary>Hạng sử dụng.</summary>
    public string? CardTypeUse { get; set; }
    /// <summary>Tên hạng thẻ.</summary>
    public string? CardTypeName { get; set; }
    /// <summary>Loại giao dịch (DISCOUNTRO).</summary>
    public string? DealPointType { get; set; }
    /// <summary>Mã chính sách chiết khấu.</summary>
    public string? PolicyCode { get; set; }
    /// <summary>% chiết khấu.</summary>
    public double PolicyDiscountRate { get; set; }
    /// <summary>Tổng tiền chiết khấu (= Round(AmountForDC * PolicyDiscountRate / 100, 2)).</summary>
    public double PointChTotal { get; set; }
    /// <summary>Doanh thu tính chiết khấu.</summary>
    public double AmountForDC { get; set; }
    /// <summary>Tên hội viên.</summary>
    public string? MemberName { get; set; }
    /// <summary>Biển số xe.</summary>
    public string? PlateNo { get; set; }
    /// <summary>Nhãn hiệu.</summary>
    public string? TradeMarkCode { get; set; }
    /// <summary>Model xe.</summary>
    public string? ModelCode { get; set; }
    /// <summary>Ngày thực hiện (giờ VN).</summary>
    public string? CreateDate { get; set; }
    /// <summary>Ngày cập nhật (giờ VN).</summary>
    public string? LogLUDateTime { get; set; }
}

/// <summary>Chính sách xét hạng thẻ (HTCReportController.GetMstRankPolicy — Mst_RankPolicy, 11 cột).</summary>
[Table("Mst_RankPolicy")]
public class MstRankPolicyEntity
{
    [Key] public int Id { get; set; }
    /// <summary>Mã chính sách xét hạng.</summary>
    public string RankPolicyCode { get; set; } = "";
    /// <summary>Mã đại lý.</summary>
    public string? DLCode { get; set; }
    /// <summary>Mã hạng thẻ.</summary>
    public string? CardType { get; set; }
    /// <summary>Giá trị định mức.</summary>
    public double Value { get; set; }
    /// <summary>Điểm tối thiểu để lên hạng.</summary>
    public double PointUpBegin { get; set; }
    /// <summary>Số lượt dịch vụ tối thiểu để lên hạng.</summary>
    public double QtyVisitUpBegin { get; set; }
    /// <summary>Điểm tối thiểu để giữ hạng.</summary>
    public double PointKeepBegin { get; set; }
    /// <summary>Số lượt dịch vụ tối thiểu để giữ hạng.</summary>
    public double QtyVisitKeepBegin { get; set; }
    /// <summary>Số tháng chu kỳ xét hạng.</summary>
    public double QtyMonth { get; set; }
    /// <summary>Ngày giờ tạo.</summary>
    public string? CreateDateTime { get; set; }
    /// <summary>Ngày giờ cập nhật cuối.</summary>
    public string? LogLUDateTime { get; set; }
}

/// <summary>Dự báo hạng thẻ kỳ tới (HTCReportController.GetCardRankExpect — Crd_Card_CalcRank, 18 cột).</summary>
[Table("Crd_Card_CalcRank")]
public class CrdCardCalcRankEntity
{
    [Key] public int Id { get; set; }
    /// <summary>Mã hội viên.</summary>
    public string MemberNo { get; set; } = "";
    /// <summary>Số thẻ.</summary>
    public string CardNo { get; set; } = "";
    /// <summary>Hạng thẻ hiện tại.</summary>
    public string? CardType { get; set; }
    /// <summary>Tên hạng thẻ hiện tại.</summary>
    public string? CardTypeName { get; set; }
    /// <summary>Mã nguồn thẻ.</summary>
    public string? CardSourceCode { get; set; }
    /// <summary>Điểm xét hạng tích lũy.</summary>
    public double PointCardRank { get; set; }
    /// <summary>Số lượt dịch vụ khả dụng.</summary>
    public double QtyVisitAvail { get; set; }
    /// <summary>Ngày bắt đầu hiệu lực.</summary>
    public string? EffDateStart { get; set; }
    /// <summary>Ngày hết hiệu lực.</summary>
    public string? EffDateEnd { get; set; }
    /// <summary>Trạng thái thẻ.</summary>
    public string? CardStatus { get; set; }
    /// <summary>Trạng thái hội viên.</summary>
    public string? MemberStatus { get; set; }
    /// <summary>Mã đại lý đăng ký.</summary>
    public string? DLCodeRegis { get; set; }
    /// <summary>Hạng thẻ dự kiến kỳ tiếp theo.</summary>
    public string? CardTypeUseExpect { get; set; }
    /// <summary>Loại biến động hạng (UP / KEEP / DOWN).</summary>
    public string? RankActionType { get; set; }
    /// <summary>Ngưỡng lượt dịch vụ lên hạng.</summary>
    public double QtyVisitUpBegin { get; set; }
    /// <summary>Ngưỡng điểm lên hạng.</summary>
    public double PointUpBegin { get; set; }
    /// <summary>Ngưỡng lượt dịch vụ giữ hạng.</summary>
    public double QtyVisitKeepBegin { get; set; }
    /// <summary>Ngưỡng điểm giữ hạng.</summary>
    public double PointKeepBegin { get; set; }
    /// <summary>Ngày giờ cập nhật cuối (dùng để lọc FromDate/ToDate).</summary>
    public string? LogLUDateTime { get; set; }
}

/// <summary>Yêu cầu đăng ký hội viên HyundaiMe (MembershipController — Req_MemberRegister, 39 cột).</summary>
[Table("Req_MemberRegister")]
public class ReqMemberRegisterEntity
{
    [Key] public int Id { get; set; }
    /// <summary>Mã lượt đăng ký hệ thống (ReqMemberRegisterCodeSys).</summary>
    public string ReqMemberRegisterCodeSys { get; set; } = "";
    /// <summary>Mã mạng lưới.</summary>
    public string? NetworkID { get; set; }
    /// <summary>Mã tổ chức.</summary>
    public string? OrgID { get; set; }
    /// <summary>Mã lượt đăng ký User.</summary>
    public string? ReqMemberRegisterCode { get; set; }
    /// <summary>Mã lượt đăng ký từ hệ thống ngoài (HyundaiMe).</summary>
    public string? ReqMemberRegisterCodeOS { get; set; }
    /// <summary>Đại lý đăng ký.</summary>
    public string? DLCodeRegis { get; set; }
    /// <summary>Ngày hội viên đăng ký.</summary>
    public string? RegisterDate { get; set; }
    /// <summary>Số khung VIN.</summary>
    public string? VIN { get; set; }
    /// <summary>Biển số xe.</summary>
    public string? CarNo { get; set; }
    /// <summary>Tên hiệu xe (luôn gán 'HYUNDAI' khi lưu theo HTCMobileTVO.cs:3972).</summary>
    public string? TradeMarkName { get; set; }
    /// <summary>Tên model xe.</summary>
    public string? ModelName { get; set; }
    /// <summary>Tên khách hàng.</summary>
    public string? CustomerName { get; set; }
    /// <summary>Số điện thoại khách hàng.</summary>
    public string? CustomerPhoneNo { get; set; }
    /// <summary>Ngày sinh khách hàng.</summary>
    public string? CustomerDateOfBirth { get; set; }
    /// <summary>MST/CCCD khách hàng.</summary>
    public string? CustomerIDNo { get; set; }
    /// <summary>Email khách hàng.</summary>
    public string? CustomerEmail { get; set; }
    /// <summary>Địa chỉ khách hàng.</summary>
    public string? CustomerAddress { get; set; }
    /// <summary>Mã giới tính.</summary>
    public string? GenderCode { get; set; }
    /// <summary>Tên giới tính.</summary>
    public string? GenderName { get; set; }
    /// <summary>Mã tỉnh/TP.</summary>
    public string? ProvinceCode { get; set; }
    /// <summary>Tên tỉnh/TP.</summary>
    public string? ProvinceName { get; set; }
    /// <summary>Mã quận/huyện.</summary>
    public string? DistrictCode { get; set; }
    /// <summary>Tên quận/huyện.</summary>
    public string? DistrictName { get; set; }
    /// <summary>Mã hội viên giới thiệu.</summary>
    public string? MemberNoIntro { get; set; }
    /// <summary>Trạng thái đồng bộ DMS ('0' = chưa đồng bộ, '1' = đã đồng bộ).</summary>
    public string? FlagIsSyncDMS { get; set; }
    /// <summary>Thời điểm đồng bộ DMS.</summary>
    public string? SyncDMSDTime { get; set; }
    /// <summary>Lỗi đồng bộ DMS (nếu có).</summary>
    public string? SyncDMSError { get; set; }
    /// <summary>Thời điểm tạo UTC.</summary>
    public string? CreateDTimeUTC { get; set; }
    /// <summary>Người tạo.</summary>
    public string? CreateBy { get; set; }
    /// <summary>Thời điểm cập nhật UTC.</summary>
    public string? LUDTimeUTC { get; set; }
    /// <summary>Người cập nhật.</summary>
    public string? LUBy { get; set; }
    /// <summary>Thời điểm duyệt UTC.</summary>
    public string? ApproveDTimeUTC { get; set; }
    /// <summary>Người duyệt.</summary>
    public string? ApproveBy { get; set; }
    /// <summary>Thời điểm hủy UTC.</summary>
    public string? CancelDTimeUTC { get; set; }
    /// <summary>Người hủy.</summary>
    public string? CancelBy { get; set; }
    /// <summary>Trạng thái yêu cầu (PENDING, APPROVE, FINISH, CANCEL, REJECT).</summary>
    public string? ReqMemberRegisterStatus { get; set; }
    /// <summary>Ghi chú / Mô tả trạng thái đẩy HyundaiMe.</summary>
    public string? Remark { get; set; }
    /// <summary>Thời điểm log cập nhật cuối UTC.</summary>
    public string? LogLUDTimeUTC { get; set; }
    /// <summary>Người log cập nhật cuối.</summary>
    public string? LogLUBy { get; set; }
    /// <summary>Mã hội viên được cấp sau khi đồng bộ DMS.</summary>
    public string? MemberNo { get; set; }
    /// <summary>Số thẻ hội viên được phát hành sau khi đồng bộ DMS.</summary>
    public string? CardNo { get; set; }
}

/// <summary>Tệp đính kèm yêu cầu đăng ký hội viên (MembershipController — ID / VEHICLE / OTHER).</summary>
[Table("Req_MemberRegisterAttachFile")]
public class ReqMemberRegisterAttachFileEntity
{
    [Key] public int Id { get; set; }
    /// <summary>Mã lượt đăng ký hệ thống.</summary>
    public string ReqMemberRegisterCodeSys { get; set; } = "";
    /// <summary>Nhóm tệp đính kèm: ID (CCCD), VEHICLE (Đăng ký xe), OTHER (Khác).</summary>
    public string AttachCategory { get; set; } = "OTHER";
    /// <summary>Số thứ tự tệp.</summary>
    public int Idx { get; set; }
    /// <summary>Mã mạng lưới.</summary>
    public string? NetworkID { get; set; }
    /// <summary>Mã tổ chức.</summary>
    public string? OrgID { get; set; }
    /// <summary>Loại tệp (JPG, PNG, PDF...).</summary>
    public string? FileType { get; set; }
    /// <summary>Tên tệp.</summary>
    public string? FileName { get; set; }
    /// <summary>Đường dẫn tệp.</summary>
    public string? FilePath { get; set; }
    /// <summary>Thời điểm cập nhật UTC.</summary>
    public string? LogLUDTimeUTC { get; set; }
    /// <summary>Người cập nhật.</summary>
    public string? LogLUBy { get; set; }
}

/// <summary>Tin tức từ Website HTC (HtcHmobileController.GetNewsFromHTCWebsite — HTCWeb_News, 15 cột).</summary>
[Table("HTCWeb_News")]
public class HtcWebNewsEntity
{
    [Key] public int Id { get; set; }
    /// <summary>Tiêu đề bài viết.</summary>
    public string? Title { get; set; }
    /// <summary>Mô tả ngắn.</summary>
    public string? Description { get; set; }
    /// <summary>Mã nhóm tin.</summary>
    public int TypeId { get; set; }
    /// <summary>Tên nhóm tin.</summary>
    public string? Type { get; set; }
    /// <summary>Mã đại lý.</summary>
    public string? DealerCode { get; set; }
    /// <summary>Tên đại lý.</summary>
    public string? DealerName { get; set; }
    /// <summary>Nội dung HTML chi tiết.</summary>
    public string? Content { get; set; }
    /// <summary>Ảnh đại diện.</summary>
    public string? Image { get; set; }
    /// <summary>Trạng thái xóa (0 = chưa xóa, 1 = đã xóa).</summary>
    public int DeletionStatus { get; set; }
    /// <summary>Cờ kích hoạt (1 = hiển thị).</summary>
    public int FlagActive { get; set; } = 1;
    /// <summary>Ngày tạo.</summary>
    public string? CreateDateTime { get; set; }
    /// <summary>Ngày cập nhật cuối.</summary>
    public string? LogLUDateTime { get; set; }
    /// <summary>Ngày xuất bản.</summary>
    public string? PublishDateTime { get; set; }
    /// <summary>Ngày xóa.</summary>
    public string? DeletionDateTime { get; set; }
}

/// <summary>Tin tức từ HTC Tablet (HtcHmobileController.GetNewsFromHTCTablet — HTCTablet_News, 14 cột).</summary>
[Table("HTCTablet_News")]
public class HtcTabletNewsEntity
{
    [Key] public int Id { get; set; }
    /// <summary>Tiêu đề tin tablet.</summary>
    public string? Title { get; set; }
    /// <summary>Mô tả ngắn.</summary>
    public string? Description { get; set; }
    /// <summary>Mã loại tin.</summary>
    public int TypeId { get; set; }
    /// <summary>Tên loại tin.</summary>
    public string? Type { get; set; }
    /// <summary>Mã đại lý.</summary>
    public string? DealerCode { get; set; }
    /// <summary>Tên đại lý.</summary>
    public string? DealerName { get; set; }
    /// <summary>Nội dung chi tiết.</summary>
    public string? Content { get; set; }
    /// <summary>Đường dẫn ảnh.</summary>
    public string? Image { get; set; }
    /// <summary>Trạng thái xóa.</summary>
    public int DeletionStatus { get; set; }
    /// <summary>Cờ hiệu lực.</summary>
    public int FlagActive { get; set; } = 1;
    /// <summary>Ngày tạo.</summary>
    public string? CreateDateTime { get; set; }
    /// <summary>Ngày cập nhật cuối.</summary>
    public string? LogLUDateTime { get; set; }
    /// <summary>Ngày xóa.</summary>
    public string? DeletionDateTime { get; set; }
}

/// <summary>Biểu phí trước bạ &amp; đăng ký theo khu vực (HtcHmobileController.GetFees — HTCWeb_LocationDiscount, 11 cột).</summary>
[Table("HTCWeb_LocationDiscount")]
public class HtcWebLocationDiscountEntity
{
    [Key] public int Id { get; set; }
    /// <summary>Tên khu vực (Hà Nội, TP.HCM, Tỉnh khác...).</summary>
    public string? Name { get; set; }
    /// <summary>Thuế trước bạ (%).</summary>
    public int StampDuty { get; set; }
    /// <summary>Phí đăng ký biển số (VNĐ).</summary>
    public decimal RegistrationFee { get; set; }
    /// <summary>Đơn vị tiền tệ.</summary>
    public string? Unit { get; set; }
    /// <summary>Ngày tạo.</summary>
    public string? CreateDateTime { get; set; }
    /// <summary>Ngày cập nhật cuối.</summary>
    public string? LogLUDateTime { get; set; }
    /// <summary>Ngày xóa.</summary>
    public string? DeletionDateTime { get; set; }
    /// <summary>Thứ tự hiển thị.</summary>
    public int Order { get; set; }
    /// <summary>Trạng thái xóa.</summary>
    public int DeletionStatus { get; set; }
    /// <summary>Cờ hiệu lực.</summary>
    public int FlagActive { get; set; } = 1;
}

/// <summary>Các khoản phí lăn bánh khác (HtcHmobileController.GetFees — HTCWeb_PriceOption, 10 cột).</summary>
[Table("HTCWeb_PriceOption")]
public class HtcWebPriceOptionEntity
{
    [Key] public int FeeId { get; set; }
    /// <summary>Tên khoản phí (Phí đường bộ, BH TNDS, Phí đăng kiểm...).</summary>
    public string? FeeName { get; set; }
    /// <summary>Giá trị phí.</summary>
    public decimal FeeValue { get; set; }
    /// <summary>Đơn vị tiền tệ.</summary>
    public string? Unit { get; set; }
    /// <summary>Ngày tạo.</summary>
    public string? CreateDateTime { get; set; }
    /// <summary>Ngày cập nhật cuối.</summary>
    public string? LogLUDateTime { get; set; }
    /// <summary>Ngày xóa.</summary>
    public string? DeletionDateTime { get; set; }
    /// <summary>Thứ tự hiển thị.</summary>
    public int Order { get; set; }
    /// <summary>Trạng thái xóa.</summary>
    public int DeletionStatus { get; set; }
    /// <summary>Cờ hiệu lực.</summary>
    public int FlagActive { get; set; } = 1;
}

/// <summary>Danh mục dòng xe trên Website HTC (HtcHmobileController.GetCars — HTCWeb_Product, 16 cột).</summary>
[Table("HTCWeb_Product")]
public class HtcWebProductEntity
{
    [Key] public int Id { get; set; }
    /// <summary>ID phân khúc xe.</summary>
    public int CategoryId { get; set; }
    /// <summary>Tên phân khúc xe (SUV, Sedan, Hatchback...).</summary>
    public string? CategoryName { get; set; }
    /// <summary>Tên dòng xe.</summary>
    public string? Name { get; set; }
    /// <summary>Mã model.</summary>
    public string? ModelCode { get; set; }
    /// <summary>Khẩu hiệu quảng bá.</summary>
    public string? Slogan { get; set; }
    /// <summary>Mô tả ngắn.</summary>
    public string? ShortDescription { get; set; }
    /// <summary>Ảnh lớn.</summary>
    public string? Image { get; set; }
    /// <summary>Ảnh thu nhỏ.</summary>
    public string? Thumbnail { get; set; }
    /// <summary>Đường dẫn brochure/catalog.</summary>
    public string? Catalog { get; set; }
    /// <summary>Ngày tạo.</summary>
    public string? CreateDateTime { get; set; }
    /// <summary>Ngày cập nhật cuối.</summary>
    public string? LogLUDateTime { get; set; }
    /// <summary>Ngày xóa.</summary>
    public string? DeletionDateTime { get; set; }
    /// <summary>Trạng thái xóa.</summary>
    public int DeletionStatus { get; set; }
    /// <summary>Cờ hiệu lực.</summary>
    public int FlagActive { get; set; } = 1;
    /// <summary>Có hỗ trợ lái thử hay không (1/0).</summary>
    public int HasTestDrive { get; set; } = 1;
    /// <summary>Loại nhiên liệu/truyền động (ICE / HEV / BEV — BEV áp 0% LPTB).</summary>
    public string FuelType { get; set; } = "ICE";
    public int BaseWarrantyYears { get; set; } = 5;
    public int BaseWarrantyKm { get; set; } = 100000;
}

/// <summary>Đặc tính nổi bật dòng xe (HtcHmobileController.GetCars — HTCWeb_Property, 10 cột).</summary>
[Table("HTCWeb_Property")]
public class HtcWebPropertyEntity
{
    [Key] public int Id { get; set; }
    /// <summary>ID dòng xe.</summary>
    public int CarId { get; set; }
    /// <summary>Tiêu đề đặc tính (Ngoại thất, Nội thất, An toàn...).</summary>
    public string? Title { get; set; }
    /// <summary>Nội dung HTML cho PC.</summary>
    public string? HtmlForPC { get; set; }
    /// <summary>Nội dung HTML cho Mobile Web.</summary>
    public string? HtmlForMobileWeb { get; set; }
    /// <summary>Nội dung HTML cho Mobile App.</summary>
    public string? HtmlForMobileApp { get; set; }
    /// <summary>Thứ tự hiển thị.</summary>
    public int Order { get; set; }
    /// <summary>Cờ hiệu lực.</summary>
    public int FlagActive { get; set; } = 1;
    /// <summary>Ngày xóa.</summary>
    public string? DeletionDateTime { get; set; }
    /// <summary>Trạng thái xóa.</summary>
    public int DeletionStatus { get; set; }
    /// <summary>Ngày cập nhật cuối.</summary>
    public string? LogLUDateTime { get; set; }
}

/// <summary>Phiên bản xe &amp; giá niêm yết (HtcHmobileController.GetCars — HTCWeb_Version, 10 cột).</summary>
[Table("HTCWeb_Version")]
public class HtcWebVersionEntity
{
    [Key] public int Id { get; set; }
    /// <summary>ID dòng xe.</summary>
    public int CarId { get; set; }
    /// <summary>Tên phiên bản.</summary>
    public string? VersionName { get; set; }
    /// <summary>Giá niêm yết.</summary>
    public decimal Price { get; set; }
    /// <summary>Đơn vị tiền tệ.</summary>
    public string? Unit { get; set; }
    /// <summary>Dung tích động cơ (L).</summary>
    public double Capacity { get; set; }
    /// <summary>Hộp số.</summary>
    public string? Gear { get; set; }
    /// <summary>Cờ hiệu lực.</summary>
    public int FlagActive { get; set; } = 1;
    /// <summary>Ngày xóa.</summary>
    public string? DeletionDateTime { get; set; }
    /// <summary>Trạng thái xóa.</summary>
    public int DeletionStatus { get; set; }
    /// <summary>Ngày cập nhật cuối.</summary>
    public string? LogLUDateTime { get; set; }
}

/// <summary>Nhóm thông số kỹ thuật xe (HtcHmobileController.GetCars — HTCWeb_Spec, 7 cột).</summary>
[Table("HTCWeb_Spec")]
public class HtcWebSpecEntity
{
    [Key] public int Id { get; set; }
    /// <summary>Tên nhóm thông số.</summary>
    public string? Name { get; set; }
    /// <summary>Loại thông số.</summary>
    public string? SpecType { get; set; }
    /// <summary>Thứ tự hiển thị.</summary>
    public int Order { get; set; }
    /// <summary>Cờ hiệu lực.</summary>
    public int FlagActive { get; set; } = 1;
    /// <summary>Ngày xóa.</summary>
    public string? DeletionDateTime { get; set; }
    /// <summary>Trạng thái xóa.</summary>
    public int DeletionStatus { get; set; }
    /// <summary>Ngày cập nhật cuối.</summary>
    public string? LogLUDateTime { get; set; }
}

/// <summary>Chi tiết thông số kỹ thuật theo phiên bản (HtcHmobileController.GetCars — HTCWeb_SpecDetail, 9 cột).</summary>
[Table("HTCWeb_SpecDetail")]
public class HtcWebSpecDetailEntity
{
    [Key] public string Id { get; set; } = "";
    /// <summary>ID nhóm thông số.</summary>
    public int SpecId { get; set; }
    /// <summary>ID phiên bản xe.</summary>
    public int VersionId { get; set; }
    /// <summary>Tên chỉ tiêu kỹ thuật.</summary>
    public string? Name { get; set; }
    /// <summary>Giá trị thông số.</summary>
    public string? Value { get; set; }
    /// <summary>Thứ tự hiển thị.</summary>
    public int Order { get; set; }
    /// <summary>Cờ hiệu lực.</summary>
    public int FlagActive { get; set; } = 1;
    /// <summary>Ngày xóa.</summary>
    public string? DeletionDateTime { get; set; }
    /// <summary>Trạng thái xóa.</summary>
    public int DeletionStatus { get; set; }
    /// <summary>Ngày cập nhật cuối.</summary>
    public string? LogLUDateTime { get; set; }
}

/// <summary>Màu xe &amp; danh sách ảnh 360 độ (HtcHmobileController.GetCars + Get360Images — HTCWeb_Color / HTCWeb_Image360, 10 cột).</summary>
[Table("HTCWeb_Color")]
public class HtcWebColorEntity
{
    [Key] public int Id { get; set; }
    /// <summary>ID dòng xe.</summary>
    public int CarId { get; set; }
    /// <summary>Ảnh màu đại diện.</summary>
    public string? Image { get; set; }
    /// <summary>Danh sách URL ảnh 360 độ lưu dạng JSON array.</summary>
    public string? Image360ListJson { get; set; }
    /// <summary>Mã màu số.</summary>
    public int Color { get; set; }
    /// <summary>Tên màu xe.</summary>
    public string? ColorName { get; set; }
    /// <summary>Cờ hiệu lực.</summary>
    public int FlagActive { get; set; } = 1;
    /// <summary>Ngày tạo.</summary>
    public string? CreateDateTime { get; set; }
    /// <summary>Ngày cập nhật cuối.</summary>
    public string? LogLUDateTime { get; set; }
    /// <summary>Ngày xóa.</summary>
    public string? DeletionDateTime { get; set; }
    /// <summary>Trạng thái xóa.</summary>
    public int DeletionStatus { get; set; }
}

/// <summary>Hồ sơ yêu cầu Bảo hành &amp; Bảo hiểm dịch vụ xưởng (Ser_WarrantyClaim).</summary>
[Table("Ser_WarrantyClaim")]
public class SerWarrantyClaimEntity
{
    [Key] public int Id { get; set; }
    /// <summary>Số hồ sơ bảo hành / bảo hiểm.</summary>
    public string ClaimNo { get; set; } = "";
    /// <summary>ID lệnh sửa chữa liên kết.</summary>
    public string ROID { get; set; } = "";
    /// <summary>Số lệnh sửa chữa hiển thị.</summary>
    public string RONo { get; set; } = "";
    /// <summary>Phân loại hồ sơ: WARRANTY (Bảo hành) hoặc INSURANCE (Bảo hiểm).</summary>
    public string ClaimType { get; set; } = "WARRANTY";
    /// <summary>Tên khách hàng.</summary>
    public string? CustomerName { get; set; }
    /// <summary>Số điện thoại khách hàng.</summary>
    public string? CustomerMobile { get; set; }
    /// <summary>Biển số xe.</summary>
    public string? PlateNo { get; set; }
    /// <summary>Số khung VIN.</summary>
    public string? VIN { get; set; }
    /// <summary>Mã dòng xe.</summary>
    public string? ModelCode { get; set; }
    /// <summary>Mã đại lý thực hiện.</summary>
    public string? DealerCode { get; set; }
    /// <summary>Mô tả hạng mục yêu cầu bảo hành/bảo hiểm.</summary>
    public string? IssueDescription { get; set; }
    /// <summary>Giá trị đề nghị bồi thường/bảo hành (VNĐ).</summary>
    public double ClaimAmount { get; set; }
    /// <summary>Giá trị đã duyệt quyết toán (VNĐ).</summary>
    public double ApprovedAmount { get; set; }
    public string? InsurerCode { get; set; }
    public string? PolicyCode { get; set; }
    public string? RejectReason { get; set; }
    /// <summary>Trạng thái hồ sơ: PENDING, APPROVED, SETTLED, REJECTED.</summary>
    public string Status { get; set; } = "PENDING";
    /// <summary>Thời điểm tạo hồ sơ.</summary>
    public string? CreateDateTime { get; set; }
    /// <summary>Thời điểm cập nhật cuối.</summary>
    public string? LogLUDateTime { get; set; }
}

/// <summary>Đánh giá chất lượng dịch vụ sau sửa chữa CSAT (Ser_CsatReview).</summary>
[Table("Ser_CsatReview")]
public class SerCsatReviewEntity
{
    [Key] public int Id { get; set; }
    /// <summary>Mã phiếu đánh giá CSAT.</summary>
    public string ReviewNo { get; set; } = "";
    /// <summary>ID lệnh sửa chữa liên kết.</summary>
    public string ROID { get; set; } = "";
    /// <summary>Số lệnh sửa chữa.</summary>
    public string RONo { get; set; } = "";
    /// <summary>Tên khách hàng đánh giá.</summary>
    public string? CustomerName { get; set; }
    /// <summary>Số điện thoại khách hàng.</summary>
    public string? CustomerMobile { get; set; }
    /// <summary>Biển số xe.</summary>
    public string? PlateNo { get; set; }
    /// <summary>Tên dòng xe.</summary>
    public string? ModelName { get; set; }
    /// <summary>Mã đại lý thực hiện.</summary>
    public string? DealerCode { get; set; }
    /// <summary>Tên cố vấn dịch vụ phụ trách.</summary>
    public string? AdvisorName { get; set; }
    /// <summary>Điểm hài lòng (1.0 - 5.0).</summary>
    public double Rating { get; set; } = 5.0;
    /// <summary>Đánh giá tiến độ giao xe.</summary>
    public string? ServiceSpeed { get; set; }
    /// <summary>Đánh giá thái độ cố vấn.</summary>
    public string? AdvisorScore { get; set; }
    /// <summary>Nhận xét chi tiết của khách hàng.</summary>
    public string? FeedbackNote { get; set; }
    /// <summary>Thời điểm gửi đánh giá.</summary>
    public string? CreateDateTime { get; set; }
    /// <summary>Thời điểm cập nhật cuối.</summary>
    public string? LogLUDateTime { get; set; }
}

// ============================================================================
// TẦNG MỞ RỘNG ENTERPRISE: MASTER ĐẠI LÝ, CVDV, GARAGE ĐA XE (VIN), TRIỆU HỒI & PUSH CAMPAIGN
// ============================================================================

/// <summary>Danh mục Đại lý 3S/2S &amp; Công suất khoang xưởng (Mst_Dealer).</summary>
[Table("Mst_Dealer")]
public class MstDealerEntity
{
    [Key] public int Id { get; set; }
    public string DealerCode { get; set; } = "";
    public string DealerName { get; set; } = "";
    public string DealerType { get; set; } = "3S";
    public string? ProvinceName { get; set; }
    public string? Address { get; set; }
    public string? Phone { get; set; }
    public string? DirectorName { get; set; }
    public int ServiceBaysCount { get; set; } = 12;
    public int SlotsPerHour { get; set; } = 4;
    public string FlagActive { get; set; } = "1";
    public string? CreatedAt { get; set; }
}

/// <summary>Danh mục Cố vấn dịch vụ &amp; KTV trưởng (Mst_ServiceAdvisor).</summary>
[Table("Mst_ServiceAdvisor")]
public class MstServiceAdvisorEntity
{
    [Key] public int Id { get; set; }
    public string AdvisorCode { get; set; } = "";
    public string FullName { get; set; } = "";
    public string DealerCode { get; set; } = "HTC.HN01";
    public string RoleType { get; set; } = "CVDV";
    public string? Specialty { get; set; }
    public string? Phone { get; set; }
    public string? CertificationLevel { get; set; }
    public int MaxDailyAppointments { get; set; } = 12;
    public string FlagActive { get; set; } = "1";
}

/// <summary>Garage Xe Khách hàng Đa Xe theo số khung VIN (Cust_VehicleGarage).</summary>
[Table("Cust_VehicleGarage")]
public class CustomerVehicleEntity
{
    [Key] public int Id { get; set; }
    public string? CustomerCode { get; set; }
    public string CustomerName { get; set; } = "";
    public string? CustomerMobile { get; set; }
    public string PlateNo { get; set; } = "";
    public string VIN { get; set; } = "";
    public string TradeMarkCode { get; set; } = "HYUNDAI";
    public string ModelCode { get; set; } = "";
    public string? ModelName { get; set; }
    public int YearModel { get; set; } = 2024;
    public string? ColorName { get; set; }
    public int OdometerKm { get; set; }
    public string? NextMaintenanceDate { get; set; }
    public int NextMaintenanceKm { get; set; } = 15000;
    public bool RecallFlag { get; set; }
    public string? RecallNote { get; set; }
    public string? DealerCode { get; set; }
    public bool IsPrimary { get; set; } = true;
    public string? CreatedAt { get; set; }
    public string? LogLUDateTime { get; set; }
}

/// <summary>Chiến dịch triệu hồi kỹ thuật theo dòng xe (Mst_RecallCampaign).</summary>
[Table("Mst_RecallCampaign")]
public class MstRecallCampaignEntity
{
    [Key] public int Id { get; set; }
    public string CampaignCode { get; set; } = "";
    public string Title { get; set; } = "";
    public string ModelCode { get; set; } = "";
    public string FixDescription { get; set; } = "";
    public string StartDate { get; set; } = "";
    public string FlagActive { get; set; } = "1";
}

/// <summary>Chiến dịch Thông báo Đẩy / Zalo ZNS &amp; Phân tích Chuyển đổi (Mkt_PushCampaign).</summary>
[Table("Mkt_PushCampaign")]
public class PushCampaignEntity
{
    [Key] public int Id { get; set; }
    public string CampaignCode { get; set; } = "";
    public string Title { get; set; } = "";
    public string Channel { get; set; } = "PUSH"; // PUSH | ZALO_ZNS | SMS
    public string TargetSegment { get; set; } = "ALL"; // ALL | PLATINUM | DUE_MAINTENANCE | RECALL
    public string? BodyPreview { get; set; }
    public int SentCount { get; set; }
    public int DeliveredCount { get; set; }
    public int OpenedCount { get; set; }
    public int BookedCount { get; set; }
    public double ConversionRatePct { get; set; }
    public string Status { get; set; } = "DRAFT"; // DRAFT | SCHEDULED | QUEUED | SENT
    public string? SentAt { get; set; }
    public string? CreatedAt { get; set; }
}

// ============================================================================
// TẦNG WAVE 2-3 & MOBILE PLATFORM: GATEWAY, MDM, OFFLINE SYNC, RELEASE TELEMETRY, WORKSHOP/LOYALTY/SHOWROOM DEPTH
// ============================================================================

[Table("Mob_DeviceRegistry")]
public class MobDeviceRegistryEntity
{
    [Key] public int Id { get; set; }
    public string DeviceId { get; set; } = "";
    public string? UserCode { get; set; }
    public string DealerCode { get; set; } = "HTC.HN01";
    public string? CustomerMobile { get; set; }
    public string Platform { get; set; } = "IOS"; // IOS | ANDROID | IPADOS
    public string OsVersion { get; set; } = "iOS 18.2";
    public string AppVersion { get; set; } = "4.8.2";
    public string DeviceModel { get; set; } = "iPhone 15 Pro";
    public string? PushToken { get; set; }
    public string MdmStatus { get; set; } = "ACTIVE"; // ACTIVE | LOCKED | REVOKED
    public string? LastSeenAt { get; set; }
    public string? RegisteredAt { get; set; }
}

[Table("Mob_SyncConflictQueue")]
public class MobSyncConflictEntity
{
    [Key] public int Id { get; set; }
    public string ConflictCode { get; set; } = "";
    public string DeviceId { get; set; } = "";
    public string? UserCode { get; set; }
    public string DealerCode { get; set; } = "HTC.HN01";
    public string EntityName { get; set; } = "Ser_RO";
    public string RecordKey { get; set; } = "";
    public int ClientVersion { get; set; } = 1;
    public int ServerVersion { get; set; } = 2;
    public string? ClientPayloadJson { get; set; }
    public string? ServerPayloadJson { get; set; }
    public string ConflictStatus { get; set; } = "OPEN"; // OPEN | RESOLVED_CLIENT | RESOLVED_SERVER | MERGED
    public string? ResolvedBy { get; set; }
    public string? ResolvedAt { get; set; }
    public string? CreatedAt { get; set; }
}

[Table("Mob_AppRelease")]
public class MobAppReleaseEntity
{
    [Key] public int Id { get; set; }
    public string Platform { get; set; } = "IOS";
    public string VersionName { get; set; } = "";
    public int BuildNumber { get; set; } = 1;
    public int RolloutPercent { get; set; } = 100;
    public string ReleaseStage { get; set; } = "PROD_100"; // BETA | STAGED_25 | PROD_100 | PAUSED
    public bool ForceUpdateFlag { get; set; }
    public string? ReleaseNotes { get; set; }
    public double CrashFreeTargetPct { get; set; } = 99.5;
    public string? PublishedAt { get; set; }
}

[Table("Mob_CrashTelemetry")]
public class MobCrashTelemetryEntity
{
    [Key] public int Id { get; set; }
    public string EventCode { get; set; } = "";
    public string Platform { get; set; } = "ANDROID";
    public string AppVersion { get; set; } = "4.8.2";
    public string DeviceModel { get; set; } = "";
    public string OsVersion { get; set; } = "";
    public string ScreenName { get; set; } = "";
    public string ErrorSummary { get; set; } = "";
    public string? StackTraceShort { get; set; }
    public string Severity { get; set; } = "ERROR"; // FATAL | ERROR | WARN
    public int Occurrences { get; set; } = 1;
    public int AffectedUsers { get; set; } = 1;
    public int LatencyMs { get; set; } = 180;
    public string Status { get; set; } = "OPEN"; // OPEN | RESOLVED
    public string? ReportedAt { get; set; }
}

[Table("Sys_GatewayCallLog")]
public class SysGatewayCallLogEntity
{
    [Key] public int Id { get; set; }
    public string TraceId { get; set; } = "";
    public string Endpoint { get; set; } = "";
    public string Method { get; set; } = "POST";
    public string DealerCode { get; set; } = "HTC.HN01";
    public string? DeviceId { get; set; }
    public string? IdempotencyKey { get; set; }
    public int HttpStatus { get; set; } = 200;
    public int LatencyMs { get; set; } = 45;
    public string? PayloadSummary { get; set; }
    public string? CalledAt { get; set; }
}

[Table("Sys_WebhookOutbox")]
public class SysWebhookOutboxEntity
{
    [Key] public int Id { get; set; }
    public string EventCode { get; set; } = "";
    public string EventType { get; set; } = "";
    public string TargetChannel { get; set; } = "HYUNDAIME_PUSH";
    public string TargetKey { get; set; } = "";
    public string? PayloadJson { get; set; }
    public string Status { get; set; } = "PENDING"; // PENDING | SENT | FAILED
    public int RetryCount { get; set; }
    public string? CreatedAt { get; set; }
    public string? SentAt { get; set; }
}

[Table("Mst_Province")]
public class MstProvinceEntity
{
    [Key] public int Id { get; set; }
    public string ProvinceCode { get; set; } = "";
    public string ProvinceName { get; set; } = "";
    public string RegionCode { get; set; } = "NORTH";
    public int StampDutyRate { get; set; } = 10;
    public decimal RegistrationFee { get; set; } = 1000000m;
    public string? LegacyProvinceCode { get; set; }
    public string FlagActive { get; set; } = "1";
}

[Table("Mst_ServiceCatalog")]
public class MstServiceCatalogEntity
{
    [Key] public int Id { get; set; }
    public string SerID { get; set; } = "";
    public string ServiceName { get; set; } = "";
    public string ROType { get; set; } = "BDD";
    public string ModelCode { get; set; } = "ALL";
    public double StandardHours { get; set; } = 1.0;
    public decimal LaborUnitPrice { get; set; } = 450000m;
    public double VatRate { get; set; } = 10;
    public int MaintenanceKmMilestone { get; set; }
    public string FlagActive { get; set; } = "1";
}

[Table("Mst_PartCatalog")]
public class MstPartCatalogEntity
{
    [Key] public int Id { get; set; }
    public string PartID { get; set; } = "";
    public string PartName { get; set; } = "";
    public string PartGroup { get; set; } = "Bảo dưỡng";
    public string Unit { get; set; } = "Cái";
    public decimal UnitPrice { get; set; } = 350000m;
    public double VatRate { get; set; } = 10;
    public int MinStockThreshold { get; set; } = 10;
    public int WarrantyMonths { get; set; } = 12;
    public string FlagActive { get; set; } = "1";
}

[Table("Mst_Param")]
public class MstParamEntity
{
    [Key] public int Id { get; set; }
    public string ParamCode { get; set; } = "";
    public string ParamGroup { get; set; } = "LOYALTY";
    public string ParamValue { get; set; } = "";
    public string DataType { get; set; } = "NUMBER";
    public string? Description { get; set; }
    public string FlagActive { get; set; } = "1";
}

[Table("Ser_RODetail")]
public class SerRoDetailEntity
{
    [Key] public int Id { get; set; }
    public string ROID { get; set; } = "";
    public string RONo { get; set; } = "";
    public string LineType { get; set; } = "LABOR"; // LABOR | PART | SUBLET
    public string ItemCode { get; set; } = "";
    public string ItemName { get; set; } = "";
    public double Qty { get; set; } = 1;
    public decimal UnitPrice { get; set; }
    public double DiscountPct { get; set; }
    public double VatRate { get; set; } = 10;
    public decimal LineTotal { get; set; }
    public string FlagActive { get; set; } = "1";
}

[Table("Ser_ROSupplement")]
public class SerRoSupplementEntity
{
    [Key] public int Id { get; set; }
    public string SupplementNo { get; set; } = "";
    public string ROID { get; set; } = "";
    public string RONo { get; set; } = "";
    public string Description { get; set; } = "";
    public decimal Amount { get; set; }
    public string? PhotoUrl { get; set; }
    public string ApprovalStatus { get; set; } = "PENDING"; // PENDING | APPROVED | REJECTED
    public string? ApprovedByCustomerAt { get; set; }
    public string? CreatedBy { get; set; }
    public string? CreatedAt { get; set; }
}

[Table("Ser_RoQcChecklist")]
public class SerRoQcChecklistEntity
{
    [Key] public int Id { get; set; }
    public string ROID { get; set; } = "";
    public string RONo { get; set; } = "";
    public bool TorqueCheckOk { get; set; } = true;
    public bool TirePressureOk { get; set; } = true;
    public bool EngineBayCleanOk { get; set; } = true;
    public bool NoDtcFaultOk { get; set; } = true;
    public string InspectorName { get; set; } = "";
    public string QcResult { get; set; } = "PASS"; // PASS | FAIL
    public string? Note { get; set; }
    public string? InspectedAt { get; set; }
}

[Table("Ser_VocTicket")]
public class SerVocTicketEntity
{
    [Key] public int Id { get; set; }
    public string TicketNo { get; set; } = "";
    public string? ReviewNo { get; set; }
    public string? ROID { get; set; }
    public string? RONo { get; set; }
    public string DealerCode { get; set; } = "HTC.HN01";
    public string? CustomerName { get; set; }
    public string? CustomerMobile { get; set; }
    public double Rating { get; set; }
    public string Priority { get; set; } = "HIGH"; // HIGH | MEDIUM | LOW
    public string? SlaDueAt { get; set; }
    public string? RootCause { get; set; }
    public string? ResolutionNote { get; set; }
    public string Status { get; set; } = "OPEN"; // OPEN | IN_PROGRESS | RESOLVED
    public string? AssignedTo { get; set; }
    public string? CreatedAt { get; set; }
    public string? ResolvedAt { get; set; }
}

[Table("Crd_PointLot")]
public class CrdPointLotEntity
{
    [Key] public int Id { get; set; }
    public string LotCode { get; set; } = "";
    public string CardNo { get; set; } = "";
    public string MemberNo { get; set; } = "";
    public long EarnedPoints { get; set; }
    public long RemainingPoints { get; set; }
    public string? SourceRef { get; set; }
    public string? ExpiresAt { get; set; }
    public string Status { get; set; } = "ACTIVE"; // ACTIVE | EXHAUSTED | EXPIRED
    public string? CreatedAt { get; set; }
}

[Table("Crd_PointAdjustRequest")]
public class CrdPointAdjustReqEntity
{
    [Key] public int Id { get; set; }
    public string RequestCode { get; set; } = "";
    public string CardNo { get; set; } = "";
    public string? CustomerName { get; set; }
    public long PointsDelta { get; set; }
    public string Reason { get; set; } = "";
    public string MakerName { get; set; } = "CVDV";
    public string? CheckerName { get; set; }
    public string Status { get; set; } = "PENDING_APPROVAL"; // PENDING_APPROVAL | APPROVED | REJECTED
    public string? CreatedAt { get; set; }
    public string? DecidedAt { get; set; }
}

[Table("Crm_TestDrive")]
public class CrmTestDriveEntity
{
    [Key] public int Id { get; set; }
    public string BookingNo { get; set; } = "";
    public string CustomerName { get; set; } = "";
    public string? CustomerMobile { get; set; }
    public string? DriverLicenseNo { get; set; }
    public string ModelCode { get; set; } = "IONIQ5";
    public string? ModelName { get; set; }
    public string DealerCode { get; set; } = "HTC.HN01";
    public string PreferredDate { get; set; } = "";
    public string PreferredTime { get; set; } = "09:30";
    public string Status { get; set; } = "NEW"; // NEW | CONFIRMED | COMPLETED | CANCELED
    public string? Note { get; set; }
    public string? CreatedAt { get; set; }
}

[Table("Crm_Quotation")]
public class CrmQuotationEntity
{
    [Key] public int Id { get; set; }
    public string QuoteNo { get; set; } = "";
    public string CustomerName { get; set; } = "";
    public string? CustomerMobile { get; set; }
    public string ModelCode { get; set; } = "";
    public string VersionName { get; set; } = "";
    public string FuelType { get; set; } = "ICE";
    public string ProvinceName { get; set; } = "Hà Nội";
    public decimal ListPrice { get; set; }
    public int StampDutyRate { get; set; }
    public decimal StampDutyAmount { get; set; }
    public decimal RegistrationFee { get; set; }
    public decimal OtherFeesTotal { get; set; }
    public decimal OnRoadTotal { get; set; }
    public string? PromoNote { get; set; }
    public string Status { get; set; } = "DRAFT"; // DRAFT | SENT | CONVERTED
    public string DealerCode { get; set; } = "HTC.HN01";
    public string? CreatedAt { get; set; }
}

[Table("Sys_AuditLog")]
public class SysAuditLogEntity
{
    [Key] public int Id { get; set; }
    public string Actor { get; set; } = "system";
    public string Action { get; set; } = "";
    public string EntityType { get; set; } = "";
    public string EntityKey { get; set; } = "";
    public string? Summary { get; set; }
    public string? CreatedAt { get; set; }
}
