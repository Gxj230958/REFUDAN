import { RegisterForm } from "@/components/auth-forms";
import { AuthMascots, AuthSceneProvider } from "@/components/auth-mascots";
import { ThemeToggle } from "@/components/theme-toggle";

export const metadata = {
  title: "REFUDAN｜注册",
};

function normalizeRole(value: string | string[] | undefined) {
  return value === "senior" ? "senior" : "junior";
}

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const role = normalizeRole(params.role);

  return (
    <div className="auth-split">
      <AuthSceneProvider>
        <div className="auth-split__layout">
          <div className="auth-hero">
            <div className="auth-hero__brand">
              <span className="auth-hero__brand-mark">✦</span>
              <span>REFUDAN</span>
            </div>

            <div>
              <span className="auth-hero__eyebrow">创建账号</span>
              <h1 className="auth-hero__title">
                {role === "senior" ? "把你的经历沉淀成数字分身。" : "让经历先开口，让 Agent 先破冰。"}
              </h1>
              <p className="auth-hero__copy">
                {role === "senior"
                  ? "注册学长账号，构建可被检索、可预沟通的经验资产，帮助“曾经的自己”。"
                  : "注册学弟账号，先过滤再社交，把匹配的学长和高质量路径推到你面前。"}
              </p>
            </div>

            <AuthMascots mode="register" />
          </div>

          <div className="auth-formcol">
            <div className="auth-formcol__inner">
              <div className="mb-6 flex justify-end">
                <ThemeToggle />
              </div>
              <RegisterForm initialRole={role} />
            </div>
          </div>
        </div>
      </AuthSceneProvider>
    </div>
  );
}
