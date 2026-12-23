export const STAGES = [
  [1,'Chưa LCNCC','#1982d6'],[2,'KH LCNCC','#52a5df'],[3,'Chấm thầu, LCNCC','#d88a16'],
  [4,'Đã LCNCC','#2ba575'],[5,'Thực hiện HĐ','#7962d8'],[6,'Thanh/Quyết toán và thanh lý HĐ','#168c91'],
  [7,'Hủy thực hiện','#d94e62'],[10,'Đơn vị khác triển khai','#617792']
] as const
export const CATALOGS: Record<string,string> = {
  tech:'Mã KT', plan:'KH/PS', order_type:'Loại đơn hàng', material:'Loại vật tư',
  delivery:'Trạng thái giao hàng', payment:'Trạng thái thanh toán'
}
export const ORDER_COLUMNS = [
  ['id','ID cập nhật'],['tech_code','Mã KT'],['request_no','Số YCMS/DV'],['owner','Người thực hiện'],
  ['plan','KH/PS'],['order_no','Số ĐH thực hiện'],['title','Tên ĐH thực hiện'],['part_no','Số phần'],
  ['part_name','Tên phần'],['stage_id','Giai đoạn thực tế'],['note','Ghi chú'],['source_ref','Mã dòng nguồn'],
  ['week_year','Năm báo cáo'],['week_no','Tuần báo cáo'],['progress','Báo cáo tuần'],
  ['contract_number','Số HĐ'],['signed_on','Ngày ký HĐ'],['delivery_terms','Thời gian giao hàng theo HĐ'],
  ['supplier_code','Mã NCC'],['value_vnd','Giá trị hợp đồng (VNĐ)'],['expected_on','Ngày dự kiến giao'],
  ['delivered_on','Ngày giao thực tế'],['acceptance','Nghiệm thu'],['payment','Thanh toán'],
  ['order_type','Mã loại đơn hàng'],['material_type','Mã loại vật tư']
] as const
export const MEMBER_COLUMNS = [
  ['id','ID cập nhật'],['username','Username'],['name','Họ và tên'],['email','Email'],
  ['department','Phòng/Ban'],['job_title','Chức vụ'],['phone','Số điện thoại'],['role','Vai trò'],
  ['active','Hoạt động'],['can_email','Quyền gửi Outlook']
] as const

export function localDate(now = new Date()) {
  return new Date(now.getTime() + 7 * 3600000).toISOString().slice(0,10)
}
export function reportingWeek(date = localDate()) {
  const thursday = new Date(date + 'T00:00:00Z')
  thursday.setUTCDate(thursday.getUTCDate() + 3 - ((thursday.getUTCDay()+6)%7))
  const year = thursday.getUTCFullYear()
  return { year, week: 1 + Math.floor((+thursday - Date.UTC(year,0,1)) / 604800000) }
}
export function weekRange(year: number, week: number) {
  const monday = new Date(Date.UTC(year,0,4))
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay()+6)%7) + (week-1)*7)
  const start = monday.toISOString().slice(0,10)
  monday.setUTCDate(monday.getUTCDate()+6)
  return {start,end:monday.toISOString().slice(0,10)}
}
export function stageName(id: unknown) {
  return STAGES.find(([code]) => code === Number(id))?.[1] || 'Chưa xác định'
}
