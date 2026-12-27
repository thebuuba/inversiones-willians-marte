import { PayrollVoucherCapturePage } from '@/components/payroll/payroll-voucher-capture-page';

export default async function PayrollVoucherCaptureRoute(props: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await props.params;
  return <PayrollVoucherCapturePage token={token} />;
}
