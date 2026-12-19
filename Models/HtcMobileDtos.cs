namespace MiniMobile.Models;

// ============================================================================
// DTOs HỢP ĐỒNG JSON 1:1 TỪ ERP.HTCMobile.Common.Models
// Giữ nguyên tên class/thuộc tính/wrapper (PascalCase) để tương thích 100% client.
// ============================================================================

#region Base Request / Response (WARQBase, WARTBase, c_K_DT_Sys, ServiceResult)

public class WARQBase
{
    public string? Tid { get; set; }
    public string? NetworkID { get; set; }
    public string? OrgID { get; set; }
    public string? TokenID { get; set; }
    public string? AccessToken { get; set; }
    public string? RefreshToken { get; set; }
    public string? UtcOffset { get; set; }
    public string? GwUserCode { get; set; }
    public string? GwPassword { get; set; }
    public string? WAUserCode { get; set; }
    public string? WAUserPassword { get; set; }
    public string? FlagIsDelete { get; set; }
    public string? FlagAppr { get; set; }
    public string? FlagIsEndUser { get; set; }
    public string? FlagIsBGUser { get; set; }
    public string? FuncType { get; set; }
    public string? Ft_RecordStart { get; set; }
    public string? Ft_RecordCount { get; set; }
    public string? Ft_WhereClause { get; set; }
    public string? Ft_Cols_Upd { get; set; }
}

public class c_K_DT_SysInfo
{
    public string? Tid { get; set; }
    public string? DigitalSignature { get; set; }
    public string? ErrorCode { get; set; }
    public string? FlagWarning { get; set; }
    public string? Remark { get; set; }
    public string? FlagCompress { get; set; }
    public string? FlagEncrypt { get; set; }
}

public class c_K_DT_SysError
{
    public string? PCode { get; set; }
    public string? PVal { get; set; }
}

public class c_K_DT_SysWarning
{
    public string? PCode { get; set; }
    public string? PVal { get; set; }
}

public class c_K_DT_Sys
{
    public List<c_K_DT_SysInfo> Lst_c_K_DT_SysInfo { get; set; } = new();
    public List<c_K_DT_SysError> Lst_c_K_DT_SysError { get; set; } = new();
    public List<c_K_DT_SysWarning> Lst_c_K_DT_SysWarning { get; set; } = new();
}

public class MySummaryTable
{
    public object? MyCount { get; set; }
}

public class WARTBase
{
    public c_K_DT_Sys? c_K_DT_Sys { get; set; }
    public MySummaryTable? MySummaryTable { get; set; }
}

public class ServiceResult<T>
{
    public bool Success { get; set; }
    public string? Message { get; set; }
    public T? Data { get; set; }
    public object? Exception { get; set; }
}

#endregion

#region Wrappers ServiceResultMobile (ApiControllerBase.cs & ServiceResultMobile.cs)

public class ServiceResultMobile<TMobile> { public string Message { get; set; } = "0"; public TMobile? Customers { get; set; } }
public class ServiceResultMobileCustUsedSv<TMobile> { public string Message { get; set; } = "0"; public TMobile? Ser_Customer { get; set; } }
public class ServiceResultReqMemberRegister<TMobile> { public string Message { get; set; } = "0"; public TMobile? Req_MemberRegister { get; set; } }
public class ServiceResultMobileSVReminders<TMobile> { public string Message { get; set; } = "0"; public TMobile? ServiceReminders { get; set; } }
public class ServiceResultMobileSVGetServiceApp<TMobile> { public string Message { get; set; } = "0"; public TMobile? ServiceGetServiceApp { get; set; } }
public class ServiceResultMobileSVCreateServiceApp<TMobile> { public string Message { get; set; } = "0"; public TMobile? CreateServiceApp { get; set; } }
public class ServiceResultMobileMembershipCards<TMobile> { public string Message { get; set; } = "0"; public TMobile? MembershipCards { get; set; } }
public class ServiceResultMobileMstRankPolicy<TMobile> { public string Message { get; set; } = "0"; public TMobile? MstRankPolicy { get; set; } }
public class ServiceResultMobileMemberDiscountTransactions<TMobile> { public string Message { get; set; } = "0"; public TMobile? MemberDiscountTransactions { get; set; } }
public class ServiceResultMobileMembershipMembers<TMobile> { public string Message { get; set; } = "0"; public TMobile? MembershipMembers { get; set; } }
public class ServiceResultMobileMembershipRanks<TMobile> { public string Message { get; set; } = "0"; public TMobile? MstCardType { get; set; } }
public class ServiceResultMobilePointsHistory<TMobile> { public string Message { get; set; } = "0"; public TMobile? PointsHistory { get; set; } }
public class ServiceResultUsedBenefitsHistory<TMobile> { public string Message { get; set; } = "0"; public TMobile? UsedBenefitsHistory { get; set; } }
public class ServiceResultGetBenefits<TMobile> { public string Message { get; set; } = "0"; public TMobile? Benefits { get; set; } }
public class ServiceResultGetExpirationPoints<TMobile> { public string Message { get; set; } = "0"; public TMobile? ExpirationPoints { get; set; } }
public class ServiceResultGetCardRankExpect<TMobile> { public string Message { get; set; } = "0"; public TMobile? CardRankExpect { get; set; } }
public class ServiceResultGetSerRoService<TMobile> { public string Message { get; set; } = "0"; public TMobile? SerRoService { get; set; } }
public class ServiceResultMobileNewsHTC<TMobile> { public string Message { get; set; } = "0"; public TMobile? News { get; set; } }
public class ServiceResultMobileNewsHTCTablet<TMobile> { public string Message { get; set; } = "0"; public TMobile? News { get; set; } }
public class ServiceResultMobileGetFeesHTC<TMobile, TMobile2> { public string Message { get; set; } = "0"; public TMobile? AreaFees { get; set; } public TMobile2? OtherFees { get; set; } }
public class ServiceResultMobileGetCarsHTC<T1, T2, T3, T4, T5, T6>
{
    public string Message { get; set; } = "0";
    public T1? Cars { get; set; }
    public T2? Properties { get; set; }
    public T3? Versions { get; set; }
    public T4? Specs { get; set; }
    public T5? SpecDetails { get; set; }
    public T6? Colors { get; set; }
}
public class ServiceResultMobileGetImages360HTC<TMobile> { public string Message { get; set; } = "0"; public TMobile? Images360 { get; set; } }

#endregion

#region 1. AppointmentServiceController DTOs

public class CreateServiceAppInput : WARQBase
{
    public string? strCustomerName { get; set; }
    public string? strCustomerMobile { get; set; }
    public string? strCustomerIDCardNo { get; set; }
    public string? strCustomerAddress { get; set; }
    public string? strPlateNo { get; set; }
    public string? strTradeMarkCode { get; set; }
    public string? strModelCode { get; set; }
    public string? strAppDateTime { get; set; }
    public string? strAppTime { get; set; }
    public string? strCusRequest { get; set; }
    public string? strCVDVCode { get; set; }
    public string? strDealerCode { get; set; }
}

public class CreateServiceApp
{
    public string? AppNo { get; set; }
}

public class GetServiceAppInput : WARQBase
{
    public string? FromDate { get; set; }
    public string? ToDate { get; set; }
    public long Count { get; set; }
}

public class GetServiceApp
{
    public long ItemCount { get; set; }
    public List<DMSSV_GetServiceApp> Items { get; set; } = new();
}

public class DMSSV_GetServiceApp
{
    public string? CustomerCode { get; set; }
    public string? CustomerName { get; set; }
    public string? CustomerMobile { get; set; }
    public string? CustomerIDCardNo { get; set; }
    public string? PlateNo { get; set; }
    public string? VIN { get; set; }
    public string? TradeMarkCode { get; set; }
    public string? ModelCode { get; set; }
    public string? ModelName { get; set; }
    public string? AppDateTime { get; set; }
    public string? AppTime { get; set; }
    public string? CusRequest { get; set; }
    public string? DealerCode { get; set; }
    public string? AppCode { get; set; }
    public string? AppNo { get; set; }
    public string? CVDVName { get; set; }
    public string? CreateDateTime { get; set; }
    public string? LogLUDTime { get; set; }
}

#endregion

#region 2. MembershipController DTOs

public class Req_MemberRegister
{
    public string? ReqMemberRegisterCodeSys { get; set; }
    public string? NetworkID { get; set; }
    public string? OrgID { get; set; }
    public string? ReqMemberRegisterCode { get; set; }
    public string? ReqMemberRegisterCodeOS { get; set; }
    public string? DLCodeRegis { get; set; }
    public string? RegisterDate { get; set; }
    public string? VIN { get; set; }
    public string? CarNo { get; set; }
    public string? TradeMarkName { get; set; }
    public string? ModelName { get; set; }
    public string? CustomerName { get; set; }
    public string? CustomerPhoneNo { get; set; }
    public string? CustomerDateOfBirth { get; set; }
    public string? CustomerIDNo { get; set; }
    public string? CustomerEmail { get; set; }
    public string? CustomerAddress { get; set; }
    public string? GenderCode { get; set; }
    public string? GenderName { get; set; }
    public string? ProvinceCode { get; set; }
    public string? ProvinceName { get; set; }
    public string? DistrictCode { get; set; }
    public string? DistrictName { get; set; }
    public string? MemberNoIntro { get; set; }
    public string? FlagIsSyncDMS { get; set; }
    public string? SyncDMSDTime { get; set; }
    public string? SyncDMSError { get; set; }
    public string? CreateDTimeUTC { get; set; }
    public string? CreateBy { get; set; }
    public string? LUDTimeUTC { get; set; }
    public string? LUBy { get; set; }
    public string? ApproveDTimeUTC { get; set; }
    public string? ApproveBy { get; set; }
    public string? CancelDTimeUTC { get; set; }
    public string? CancelBy { get; set; }
    public string? ReqMemberRegisterStatus { get; set; }
    public string? Remark { get; set; }
    public string? LogLUDTimeUTC { get; set; }
    public string? LogLUBy { get; set; }
    public string? MemberNo { get; set; }
    public string? CardNo { get; set; }
}

public class Req_MemberRegisterAttachFile
{
    public string? ReqMemberRegisterCodeSys { get; set; }
    public int Idx { get; set; }
    public string? NetworkID { get; set; }
    public string? OrgID { get; set; }
    public string? FileType { get; set; }
    public string? FileName { get; set; }
    public string? FilePath { get; set; }
    public string? LogLUDTimeUTC { get; set; }
    public string? LogLUBy { get; set; }
    public string? MemberNo { get; set; }
    public string? CardNo { get; set; }
}

public class Req_MemberRegisterIDAttachFile : Req_MemberRegisterAttachFile { }
public class Req_MemberRegisterVehicleAttachFile : Req_MemberRegisterAttachFile { }

public class Req_MemberRegisterRT
{
    public string? ReqMemberRegisterCodeSys { get; set; }
    public string? ReqMemberRegisterCodeOS { get; set; }
}

public class RQ_Req_MemberRegister : WARQBase
{
    public string? Rt_Cols_Req_MemberRegister { get; set; }
    public Req_MemberRegister? Req_MemberRegister { get; set; }
    public List<Req_MemberRegister>? Lst_Req_MemberRegister { get; set; }
    public List<Req_MemberRegisterIDAttachFile>? Lst_Req_MemberRegisterIDAttachFile { get; set; }
    public List<Req_MemberRegisterVehicleAttachFile>? Lst_Req_MemberRegisterVehicleAttachFile { get; set; }
    public List<Req_MemberRegisterAttachFile>? Lst_Req_MemberRegisterAttachFile { get; set; }
}

public class RT_Req_MemberRegister_HyundaiMe
{
    public string? code { get; set; }
    public string? message { get; set; }
}

public class RT_Req_MemberRegister : WARTBase
{
    public Req_MemberRegister? Req_MemberRegister { get; set; }
    public List<Req_MemberRegister>? Lst_Req_MemberRegister { get; set; }
    public List<Req_MemberRegisterIDAttachFile>? Lst_Req_MemberRegisterIDAttachFile { get; set; }
    public List<Req_MemberRegisterVehicleAttachFile>? Lst_Req_MemberRegisterVehicleAttachFile { get; set; }
    public List<Req_MemberRegisterAttachFile>? Lst_Req_MemberRegisterAttachFile { get; set; }
    public RT_Req_MemberRegister_HyundaiMe? RT_Req_MemberRegister_HyundaiMe { get; set; }
}

#endregion

#region 3. HTCReportController DTOs (14 actions)

public class DateRangeCountInput : WARQBase
{
    public string? FromDate { get; set; }
    public string? ToDate { get; set; }
    public long Count { get; set; }
}

public class CustomersBoughtCarInput : DateRangeCountInput { }
public class CustomersUsedServiceInput : DateRangeCountInput { }
public class MembershipCardsInput : DateRangeCountInput { }
public class GetPointsHistoryInput : DateRangeCountInput { }
public class GetUsedBenefitsHistoryInput : DateRangeCountInput { }
public class GetBenefitsInput : DateRangeCountInput { }
public class GetSerRoServiceInput : DateRangeCountInput { }
public class MstRankPolicyInput : DateRangeCountInput { }
public class GetExpirationPointsInput : DateRangeCountInput { }
public class GetCardRankExpectInput : DateRangeCountInput { }

public class GetServiceRemindersInput : WARQBase
{
    public string? Date { get; set; }
    public long Count { get; set; }
}

public class MembershipRanksInput : WARQBase
{
    public string? FromDate { get; set; }
    public string? ToDate { get; set; }
}

public class MembershipUpgradeCardsInput : DateRangeCountInput
{
    public string? MemberNo { get; set; }
}

public class DMSSales_Dls_DealCustomer
{
    public string? DealNo { get; set; }
    public string? CustomerCode { get; set; }
    public string? CustomerName { get; set; }
    public string? CustomerMobile { get; set; }
    public string? DealDate { get; set; }
    public string? CustomerIDCardNo { get; set; }
    public string? CustomerGender { get; set; }
    public string? CustomerAddress { get; set; }
    public string? PlateNo { get; set; }
    public string? VIN { get; set; }
    public string? TradeMarkCode { get; set; }
    public string? ModelCode { get; set; }
    public string? ModelName { get; set; }
    public string? DealerCode { get; set; }
    public string? CreateDateTime { get; set; }
    public string? LogLUDateTime { get; set; }
}
public class DMSSales_CustomersBoughtCar { public long ItemCount { get; set; } public List<DMSSales_Dls_DealCustomer> Items { get; set; } = new(); }

public class DMSSV_CustomersUsedService
{
    public string? ROID { get; set; }
    public string? RONo { get; set; }
    public string? CustomerCode { get; set; }
    public string? CustomerName { get; set; }
    public string? CustomerMobile { get; set; }
    public string? ActualDeliveryDate { get; set; }
    public string? CustomerIDCardNo { get; set; }
    public string? CustomerGender { get; set; }
    public string? CustomerAddress { get; set; }
    public string? CarID { get; set; }
    public string? PlateNo { get; set; }
    public string? VIN { get; set; }
    public string? TradeMarkCode { get; set; }
    public string? ModelCode { get; set; }
    public string? ModelName { get; set; }
    public string? DealerCode { get; set; }
    public string? CreateDateTime { get; set; }
    public string? LogLUDateTime { get; set; }
}
public class CustomersUsedService { public long ItemCount { get; set; } public List<DMSSV_CustomersUsedService> Items { get; set; } = new(); }

public class DMSSV_GetServiceReminders
{
    public string? ROID { get; set; }
    public string? RONo { get; set; }
    public string? CustomerCode { get; set; }
    public string? CustomerName { get; set; }
    public string? CustomerMobile { get; set; }
    public string? CustomerIDCardNo { get; set; }
    public string? CarID { get; set; }
    public string? PlateNo { get; set; }
    public string? VIN { get; set; }
    public string? TradeMarkCode { get; set; }
    public string? ModelCode { get; set; }
    public string? ModelName { get; set; }
    public string? ReminderMaintanceDate { get; set; }
    public string? DealerCode { get; set; }
}
public class GetServiceReminders { public long ItemCount { get; set; } public List<DMSSV_GetServiceReminders> Items { get; set; } = new(); }

public class Membership_GetMembershipCards
{
    public string? MemberNo { get; set; }
    public string? CardNo { get; set; }
    public string? CardType { get; set; }
    public string? CardTypeName { get; set; }
    public string? CardSourceCode { get; set; }
    public double PointsInThePeriod { get; set; }
    public double PointAvail { get; set; }
    public double PointTotal { get; set; }
    public double TotalAmountMember { get; set; }
    public double TotalSpentAmountMember { get; set; }
    public double Balance { get; set; }
    public string? CustomerCode { get; set; }
    public string? CustomerName { get; set; }
    public string? CustomerIDCardNo { get; set; }
    public string? CustomerGender { get; set; }
    public string? DateOfBirth { get; set; }
    public string? CustomerMobile { get; set; }
    public string? CustomerAddress { get; set; }
    public string? ProvinceCode { get; set; }
    public string? ProvinceName { get; set; }
    public string? DistrictCode { get; set; }
    public string? DistrictName { get; set; }
    public string? PlateNo { get; set; }
    public string? VIN { get; set; }
    public string? TradeMarkCode { get; set; }
    public string? ModelCode { get; set; }
    public string? ModelName { get; set; }
    public string? EffDateStart { get; set; }
    public string? EffDateEnd { get; set; }
    public string? CardStatus { get; set; }
    public string? MemberStatus { get; set; }
    public string? DealerCode { get; set; }
    public string? CreateDateTime { get; set; }
    public string? LogLUDateTime { get; set; }
    public string? DeletionDateTime { get; set; }
    public string? Remark { get; set; }
    public string? DeletionStatus { get; set; }
    public string? RegistrationDate { get; set; }
    public double PointPurchaseAddCar { get; set; }
    public double PointBonus { get; set; }
    public double QtyVisitAvail { get; set; }
}
public class GetMembershipCards { public long ItemCount { get; set; } public List<Membership_GetMembershipCards> Items { get; set; } = new(); }

public class Membership_GetMembershipRanks
{
    public string? CardType { get; set; }
    public string? CardTypeName { get; set; }
    public string? CreateDateTime { get; set; }
    public string? LogLUDateTime { get; set; }
    public string? DeletionDateTime { get; set; }
    public string? DeletionStatus { get; set; }
    public string? FlagActive { get; set; }
}
public class GetMembershipRanks { public long ItemCount { get; set; } public List<Membership_GetMembershipRanks> Items { get; set; } = new(); }

public class Membership_GetPointsHistory
{
    public string? AutoId { get; set; }
    public string? RefCode { get; set; }
    public string? DealPointType { get; set; }
    public string? CardNo { get; set; }
    public string? CardType { get; set; }
    public string? CardTypeName { get; set; }
    public long PointChTotal { get; set; }
    public double AmountChTotal { get; set; }
    public string? CustomerCode { get; set; }
    public string? CustomerName { get; set; }
    public string? PlateNo { get; set; }
    public string? TradeMarkCode { get; set; }
    public string? ModelCode { get; set; }
    public string? ModelName { get; set; }
    public string? CreateDateTime { get; set; }
    public string? LogLUDateTime { get; set; }
    public string? DeletionDateTime { get; set; }
    public string? DeletionStatus { get; set; }
    public string? DealerCode { get; set; }
    public string? Email { get; set; }
    public string? MemberNo { get; set; }
    public double AmountChAfter { get; set; }
    public double PointChRankTotal { get; set; }
    public string? PointExpiryDTime { get; set; }
    public double AmountRef { get; set; }
    public double DiscountAmount { get; set; }
}
public class GetPointsHistory { public long ItemCount { get; set; } public List<Membership_GetPointsHistory> Items { get; set; } = new(); }

public class Membership_GetUsedBenefitsHistory
{
    public string? AutoId { get; set; }
    public string? PrProgramCode { get; set; }
    public string? PrProgramName { get; set; }
    public long Qty { get; set; }
    public long QtyPrUsed { get; set; }
    public long QtyBenefitUsed { get; set; }
    public string? CardNo { get; set; }
    public string? CardType { get; set; }
    public string? CardTypeName { get; set; }
    public string? CustomerCode { get; set; }
    public string? CustomerName { get; set; }
    public string? VIN { get; set; }
    public string? PlateNo { get; set; }
    public string? UsePrmDTime { get; set; }
    public string? DealerCode { get; set; }
    public string? RefNo { get; set; }
    public string? MemberNo { get; set; }
    public string? CreateDateTime { get; set; }
    public string? LogLUDateTime { get; set; }
    public string? DeletionDateTime { get; set; }
    public string? DeletionStatus { get; set; }
}
public class GetUsedBenefitsHistory { public long ItemCount { get; set; } public List<Membership_GetUsedBenefitsHistory> Items { get; set; } = new(); }

public class Membership_GetBenefits
{
    public string? ProgramCode { get; set; }
    public string? ProgramName { get; set; }
    public string? ProgramDesc { get; set; }
    public string? DealPointType { get; set; }
    public string? CardType { get; set; }
    public string? ProgramType { get; set; }
    public long Qty { get; set; }
    public long Point { get; set; }
    public double AmountUnit { get; set; }
    public string? EffDateStart { get; set; }
    public string? EffDateEnd { get; set; }
    public string? FlagActive { get; set; }
    public string? DealerCode { get; set; }
    public string? DeletionStatus { get; set; }
    public string? CreateDateTime { get; set; }
    public string? LogLUDateTime { get; set; }
    public string? DeletionDateTime { get; set; }
    public double PointRatio { get; set; }
    public double DiscountRate { get; set; }
    public string? Unit { get; set; }
    public long VoucherExpireDays { get; set; }
    public string? ModelCode { get; set; }
}
public class GetBenefits { public long ItemCount { get; set; } public List<Membership_GetBenefits> Items { get; set; } = new(); }

public class DMSSV_SerRoService
{
    public string? CustomerCode { get; set; }
    public string? CustomerName { get; set; }
    public string? CustomerMobile { get; set; }
    public string? CustomerIDCardNo { get; set; }
    public string? PlateNo { get; set; }
    public string? VIN { get; set; }
    public string? TradeMarkCode { get; set; }
    public string? ModelCode { get; set; }
    public string? ModelName { get; set; }
    public string? CheckInDateTime { get; set; }
    public string? ActualDeliveryDateTime { get; set; }
    public string? PlanedDeliveryDateTime { get; set; }
    public string? StatusCode { get; set; }
    public string? StatusName { get; set; }
    public string? FlagPause { get; set; }
    public string? RONo { get; set; }
    public string? CusRequest { get; set; }
    public string? DealerCode { get; set; }
    public string? KM { get; set; }
    public string? CreatorCode { get; set; }
    public string? Creator { get; set; }
    public string? CreateDateTime { get; set; }
    public string? LogLUDateTime { get; set; }
    public string? DeletionTime { get; set; }
    public string? DeletionStatus { get; set; }
}
public class SerRoService { public long ItemCount { get; set; } public List<DMSSV_SerRoService> Items { get; set; } = new(); }

public class Membership_GetUpgradeCardConditions
{
    public string? MemberNo { get; set; }
    public string? DLCode { get; set; }
    public string? CardNo { get; set; }
    public string? CardType { get; set; }
    public double QtyVisitAvail { get; set; }
    public double PointAvail { get; set; }
    public double MaxServicesInThePeriod { get; set; }
    public double MaxPointsInThePeriod { get; set; }
    public string? LogLUDateTime { get; set; }
}
public class GetUpgradeCardConditions { public long ItemCount { get; set; } public List<Membership_GetUpgradeCardConditions> Items { get; set; } = new(); }

public class Membership_MemberDiscountTransaction
{
    public string? AutoId { get; set; }
    public string? RefNo { get; set; }
    public string? DLCode { get; set; }
    public string? MemberNo { get; set; }
    public string? CardNo { get; set; }
    public string? CardTypeUse { get; set; }
    public string? CardTypeName { get; set; }
    public string? DealPointType { get; set; }
    public string? PolicyCode { get; set; }
    public double PolicyDiscountRate { get; set; }
    public double PointChTotal { get; set; }
    public double AmountForDC { get; set; }
    public string? MemberName { get; set; }
    public string? PlateNo { get; set; }
    public string? TradeMarkCode { get; set; }
    public string? ModelCode { get; set; }
    public string? CreateDate { get; set; }
    public string? LogLUDateTime { get; set; }
}
public class GetMemberDiscountTransactions { public long ItemCount { get; set; } public List<Membership_MemberDiscountTransaction> Items { get; set; } = new(); }

public class Membership_GetMstRankPolicy
{
    public string? RankPolicyCode { get; set; }
    public string? DLCode { get; set; }
    public string? CardType { get; set; }
    public double Value { get; set; }
    public double PointUpBegin { get; set; }
    public double QtyVisitUpBegin { get; set; }
    public double PointKeepBegin { get; set; }
    public double QtyVisitKeepBegin { get; set; }
    public double QtyMonth { get; set; }
    public string? CreateDateTime { get; set; }
    public string? LogLUDateTime { get; set; }
}
public class GetMstRankPolicy { public long ItemCount { get; set; } public List<Membership_GetMstRankPolicy> Items { get; set; } = new(); }

public class Membership_GetExpirationPoints
{
    public string? MemberNo { get; set; }
    public string? CardNo { get; set; }
    public string? CardType { get; set; }
    public string? CardTypeName { get; set; }
    public string? CardSourceCode { get; set; }
    public double PointCardRank { get; set; }
    public double PointAvail { get; set; }
    public double PointTotal { get; set; }
    public double AmountChTotal { get; set; }
}
public class GetExpirationPoints { public long ItemCount { get; set; } public List<Membership_GetExpirationPoints> Items { get; set; } = new(); }

public class Membership_GetCardRankExpect
{
    public string? MemberNo { get; set; }
    public string? CardNo { get; set; }
    public string? CardType { get; set; }
    public string? CardTypeName { get; set; }
    public string? CardSourceCode { get; set; }
    public double PointCardRank { get; set; }
    public double QtyVisitAvail { get; set; }
    public string? EffDateStart { get; set; }
    public string? EffDateEnd { get; set; }
    public string? CardStatus { get; set; }
    public string? MemberStatus { get; set; }
    public string? DLCodeRegis { get; set; }
    public string? CardTypeUseExpect { get; set; }
    public string? RankActionType { get; set; }
    public double QtyVisitUpBegin { get; set; }
    public double PointUpBegin { get; set; }
    public double QtyVisitKeepBegin { get; set; }
    public double PointKeepBegin { get; set; }
}
public class GetCardRankExpect { public long ItemCount { get; set; } public List<Membership_GetCardRankExpect> Items { get; set; } = new(); }

#endregion

#region 4. HtcHmobileController DTOs (5 actions)

public class GetNewsFromHTCWebsiteInput : DateRangeCountInput { }
public class GetFeesFromHTCWebsiteInput : DateRangeCountInput { }
public class GetCarsFromHTCWebsiteInput : DateRangeCountInput { }
public class GetImages360FromHTCWebsiteInput : DateRangeCountInput { }
public class GetNewsFromHTCTabletInput : DateRangeCountInput { }

public class OtherInfo
{
    public string? Stylesheet { get; set; }
    public string? Javascript { get; set; }
    public string? PathDomain { get; set; }
}

public class HTCWeb_GetNewsFromHTCWebsite
{
    public int Id { get; set; }
    public string? Title { get; set; }
    public string? Description { get; set; }
    public int TypeId { get; set; }
    public string? Type { get; set; }
    public string? DealerCode { get; set; }
    public string? DealerName { get; set; }
    public string? Content { get; set; }
    public string? Image { get; set; }
    public int DeletionStatus { get; set; }
    public int FlagActive { get; set; }
    public string? CreateDateTime { get; set; }
    public string? LogLUDateTime { get; set; }
    public string? PublishDateTime { get; set; }
    public string? DeletionDateTime { get; set; }
}

public class NewsAllData
{
    public int ItemCount { get; set; }
    public List<HTCWeb_GetNewsFromHTCWebsite> Items { get; set; } = new();
    public List<OtherInfo> GetWebOtherInformation { get; set; } = new();
}

public class NewsHTCTabletAPI
{
    public int Id { get; set; }
    public string? Title { get; set; }
    public string? Description { get; set; }
    public int TypeId { get; set; }
    public string? Type { get; set; }
    public string? DealerCode { get; set; }
    public string? DealerName { get; set; }
    public string? Content { get; set; }
    public string? Image { get; set; }
    public int DeletionStatus { get; set; }
    public int FlagActive { get; set; }
    public string? CreateDateTime { get; set; }
    public string? LogLUDateTime { get; set; }
    public string? DeletionDateTime { get; set; }
}

public class NewsHTCTabletAllData
{
    public int ItemCount { get; set; }
    public List<NewsHTCTabletAPI> Items { get; set; } = new();
    public List<OtherInfo> GetTabletInformation { get; set; } = new();
}

public class LocationDiscountsAPI
{
    public int Id { get; set; }
    public string? Name { get; set; }
    public int StampDuty { get; set; }
    public decimal RegistrationFee { get; set; }
    public string? Unit { get; set; }
    public string? CreateDateTime { get; set; }
    public string? LogLUDateTime { get; set; }
    public string? DeletionDateTime { get; set; }
    public int Order { get; set; }
    public int DeletionStatus { get; set; }
    public int FlagActive { get; set; }
}
public class AreaFeesAllData { public int ItemCount { get; set; } public List<LocationDiscountsAPI> Items { get; set; } = new(); }

public class PriceOptionAPI
{
    public int FeeId { get; set; }
    public string? FeeName { get; set; }
    public decimal FeeValue { get; set; }
    public string? Unit { get; set; }
    public string? CreateDateTime { get; set; }
    public string? LogLUDateTime { get; set; }
    public string? DeletionDateTime { get; set; }
    public int Order { get; set; }
    public int DeletionStatus { get; set; }
    public int FlagActive { get; set; }
}
public class OtherFeesAllData { public int ItemCount { get; set; } public List<PriceOptionAPI> Items { get; set; } = new(); }

public class ProductsAPI
{
    public int Id { get; set; }
    public int CategoryId { get; set; }
    public string? CategoryName { get; set; }
    public string? Name { get; set; }
    public string? ModelCode { get; set; }
    public string? Slogan { get; set; }
    public string? ShortDescription { get; set; }
    public string? Image { get; set; }
    public string? Thumbnail { get; set; }
    public string? Catalog { get; set; }
    public string? CreateDateTime { get; set; }
    public string? LogLUDateTime { get; set; }
    public string? DeletionDateTime { get; set; }
    public int DeletionStatus { get; set; }
    public int FlagActive { get; set; }
    public int HasTestDrive { get; set; }
    public string FuelType { get; set; } = "ICE";
    public int BaseWarrantyYears { get; set; } = 5;
    public int BaseWarrantyKm { get; set; } = 100000;
}
public class CarsAllData { public int ItemCount { get; set; } public List<ProductsAPI> Items { get; set; } = new(); }

public class PropertysAPI
{
    public int Id { get; set; }
    public int CarId { get; set; }
    public string? Title { get; set; }
    public string? HtmlForPC { get; set; }
    public string? HtmlForMobileWeb { get; set; }
    public string? HtmlForMobileApp { get; set; }
    public int Order { get; set; }
    public int FlagActive { get; set; }
    public string? DeletionDateTime { get; set; }
    public int DeletionStatus { get; set; }
}
public class PropertysAllData
{
    public int ItemCount { get; set; }
    public List<PropertysAPI> Items { get; set; } = new();
    public List<OtherInfo> GetWebOtherInformation { get; set; } = new();
}

public class VersionsAPI
{
    public int Id { get; set; }
    public int CarId { get; set; }
    public string? VersionName { get; set; }
    public decimal Price { get; set; }
    public string? Unit { get; set; }
    public double Capacity { get; set; }
    public string? Gear { get; set; }
    public int FlagActive { get; set; }
    public string? DeletionDateTime { get; set; }
    public int DeletionStatus { get; set; }
}
public class VersionsAllData { public int ItemCount { get; set; } public List<VersionsAPI> Items { get; set; } = new(); }

public class SpecsAPI
{
    public int Id { get; set; }
    public string? Name { get; set; }
    public string? SpecType { get; set; }
    public int Order { get; set; }
    public int FlagActive { get; set; }
    public string? DeletionDateTime { get; set; }
    public int DeletionStatus { get; set; }
}
public class SpecsAllData { public int ItemCount { get; set; } public List<SpecsAPI> Items { get; set; } = new(); }

public class SpecDetailsAPI
{
    public string? Id { get; set; }
    public int SpecId { get; set; }
    public int VersionId { get; set; }
    public string? Name { get; set; }
    public string? Value { get; set; }
    public int Order { get; set; }
    public int FlagActive { get; set; }
    public string? DeletionDateTime { get; set; }
    public int DeletionStatus { get; set; }
}
public class SpecDetailsAllData { public int ItemCount { get; set; } public List<SpecDetailsAPI> Items { get; set; } = new(); }

public class FileItem { public string? Url { get; set; } }

public class ColorsAPI
{
    public int CarId { get; set; }
    public string? Image { get; set; }
    public List<FileItem> Image360List { get; set; } = new();
    public int Color { get; set; }
    public string? ColorName { get; set; }
    public int FlagActive { get; set; }
    public string? DeletionDateTime { get; set; }
    public int DeletionStatus { get; set; }
}
public class ColorsAllData { public int ItemCount { get; set; } public List<ColorsAPI> Items { get; set; } = new(); }

public class Images360API
{
    public int CarId { get; set; }
    public string? Image { get; set; }
    public List<string> Image360List { get; set; } = new();
    public int Color { get; set; }
    public string? ColorName { get; set; }
    public int FlagActive { get; set; }
    public string? CreateDateTime { get; set; }
    public string? LogLUDateTime { get; set; }
    public string? DeletionDateTime { get; set; }
    public int DeletionStatus { get; set; }
}
public class Images360AllData { public int ItemCount { get; set; } public List<Images360API> CarColors { get; set; } = new(); }

#endregion
