import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Chính sách bảo mật (Privacy Policy) | H2 MilkTea',
  description:
    'Chính sách bảo mật và cam kết sử dụng dữ liệu Google Drive API của ứng dụng H2MilkTea-doan (H2 MilkTea).',
};

export default function PrivacyPolicyPage() {
  return (
    <main className="min-h-screen bg-slate-50 text-slate-800 py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto bg-white border border-slate-200 rounded-2xl shadow-sm p-6 sm:p-10 space-y-8">
        <header className="border-b border-slate-200 pb-6 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-amber-700">
            H2 MilkTea • H2MilkTea-doan
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
            Chính sách bảo mật (Privacy Policy)
          </h1>
          <p className="text-sm text-slate-500">
            Ngày hiệu lực: 23/12/2026 &middot; Liên hệ:{' '}
            <a
              href="mailto:tiengame2k5@gmail.com"
              className="text-amber-700 hover:underline font-medium"
            >
              tiengame2k5@gmail.com
            </a>
          </p>
        </header>

        <section className="space-y-3 text-sm leading-relaxed">
          <h2 className="text-lg font-bold text-slate-900">
            1. Giới thiệu (Introduction)
          </h2>
          <p>
            Trang này mô tả cách ứng dụng <strong>H2MilkTea-doan</strong> (thuộc hệ thống quản lý
            quán <strong>H2 MilkTea</strong>, địa chỉ:{' '}
            <a
              href="https://h2milktea-doan.vercel.app"
              className="text-amber-700 hover:underline"
            >
              https://h2milktea-doan.vercel.app
            </a>
            ) thu thập, sử dụng, lưu trữ và bảo vệ thông tin khi người dùng sử dụng tính năng liên
            kết Google Drive để sao lưu dữ liệu.
          </p>
        </section>

        <section className="space-y-3 text-sm leading-relaxed">
          <h2 className="text-lg font-bold text-slate-900">
            2. Dữ liệu chúng tôi truy cập (Data We Access)
          </h2>
          <p>
            Khi bạn chủ động kết nối tài khoản Google với ứng dụng để sao lưu dữ liệu, hệ thống có
            thể yêu cầu và xử lý:
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-slate-700">
            <li>
              <strong>Thông tin tài khoản Google cơ bản</strong> (địa chỉ email, tên hiển thị) để
              hiển thị tài khoản đang được liên kết sao lưu.
            </li>
            <li>
              <strong>Quyền truy cập Google Drive</strong> nhằm tạo thư mục, tải lên và lưu trữ các
              bản sao lưu (backup) dữ liệu vận hành quán do chính bạn khởi tạo hoặc lên lịch.
            </li>
          </ul>
          <p className="text-slate-600">
            Ứng dụng <strong>không</strong> đọc, chỉnh sửa hay xóa các tệp tin cá nhân khác không
            liên quan trên Google Drive của bạn.
          </p>
        </section>

        <section className="space-y-3 text-sm leading-relaxed">
          <h2 className="text-lg font-bold text-slate-900">
            3. Mục đích sử dụng dữ liệu (How We Use Your Data)
          </h2>
          <ul className="list-disc pl-5 space-y-1.5 text-slate-700">
            <li>Tạo và lưu trữ các tệp sao lưu dữ liệu (đơn hàng, thực đơn, kho, cấu hình quán) lên Google Drive của chính người dùng.</li>
            <li>Hỗ trợ người dùng khôi phục dữ liệu khi cần thiết.</li>
            <li>Hiển thị trạng thái kết nối và lịch sử sao lưu trong phần cài đặt của ứng dụng.</li>
          </ul>
        </section>

        <section className="space-y-3 text-sm leading-relaxed">
          <h2 className="text-lg font-bold text-slate-900">
            4. Chia sẻ, chuyển giao và bảo mật dữ liệu (Data Sharing &amp; Security)
          </h2>
          <ul className="list-disc pl-5 space-y-1.5 text-slate-700">
            <li>
              Chúng tôi <strong>không bán</strong>, cho thuê hoặc chia sẻ dữ liệu Google của bạn
              cho bên thứ ba vì mục đích quảng cáo hoặc thương mại.
            </li>
            <li>
              Dữ liệu sao lưu được truyền qua kết nối mã hóa HTTPS/TLS và lưu trực tiếp trong không
              gian Google Drive thuộc quyền kiểm soát của chính bạn.
            </li>
            <li>
              Chúng tôi chỉ duy trì thông tin xác thực trong thời gian bạn bật tính năng sao lưu tự
              động.
            </li>
          </ul>
        </section>

        <section className="space-y-3 text-sm leading-relaxed">
          <h2 className="text-lg font-bold text-slate-900">
            5. Quyền kiểm soát, thu hồi quyền và xóa dữ liệu (Data Retention &amp; Revocation)
          </h2>
          <p>Bạn có toàn quyền ngắt kết nối và xóa dữ liệu bất kỳ lúc nào:</p>
          <ul className="list-disc pl-5 space-y-1.5 text-slate-700">
            <li>
              Thu hồi quyền truy cập Google của ứng dụng tại{' '}
              <a
                href="https://myaccount.google.com/permissions"
                target="_blank"
                rel="noopener noreferrer"
                className="text-amber-700 hover:underline"
              >
                https://myaccount.google.com/permissions
              </a>
              .
            </li>
            <li>Xóa trực tiếp các tệp backup đã lưu trong Google Drive của bạn.</li>
            <li>
              Gửi yêu cầu xóa dữ liệu liên quan đến tài khoản qua email{' '}
              <a
                href="mailto:tiengame2k5@gmail.com"
                className="text-amber-700 hover:underline"
              >
                tiengame2k5@gmail.com
              </a>
              .
            </li>
          </ul>
        </section>

        <section className="space-y-3 text-sm leading-relaxed bg-amber-50 border border-amber-200 rounded-xl p-4 sm:p-5">
          <h2 className="text-base font-bold text-slate-900">
            6. Google API Services User Data Policy (Limited Use Disclosure)
          </h2>
          <p className="text-slate-700">
            <strong>H2MilkTea-doan&apos;s</strong> use and transfer to any other app of information
            received from Google APIs will adhere to the{' '}
            <a
              href="https://developers.google.com/terms/api-services-user-data-policy"
              target="_blank"
              rel="noopener noreferrer"
              className="text-amber-800 font-semibold hover:underline"
            >
              Google API Services User Data Policy
            </a>
            , including the Limited Use requirements.
          </p>
          <p className="text-slate-700">
            Specifically, <strong>H2MilkTea-doan</strong> only accesses Google Drive data requested
            by the user to upload, store, and restore store backup files inside the user&apos;s own
            Google Drive. We do not sell Google user data, do not use it for advertising, and do not
            transfer it to third parties except as necessary to provide the backup feature requested
            by the user or to comply with applicable law.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed">
          <h2 className="text-lg font-bold text-slate-900">7. Liên hệ (Contact)</h2>
          <p>
            Nếu bạn có bất kỳ câu hỏi nào về Chính sách bảo mật này, vui lòng liên hệ:
          </p>
          <ul className="list-disc pl-5 space-y-1 text-slate-700">
            <li>Ứng dụng: H2MilkTea-doan (H2 MilkTea)</li>
            <li>
              Email hỗ trợ:{' '}
              <a
                href="mailto:tiengame2k5@gmail.com"
                className="text-amber-700 hover:underline font-medium"
              >
                tiengame2k5@gmail.com
              </a>
            </li>
            <li>Website: https://h2milktea-doan.vercel.app</li>
          </ul>
        </section>

        <footer className="pt-6 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
          <span>© 2026 H2 MilkTea</span>
          <Link href="/" className="text-amber-700 font-semibold hover:underline">
            ← Quay lại trang chủ
          </Link>
        </footer>
      </div>
    </main>
  );
}
