import { LoginForm } from "@/components/auth-forms";
import { AuthMascots, AuthSceneProvider } from "@/components/auth-mascots";
import { ThemeToggle } from "@/components/theme-toggle";

export const metadata = {
  title: "REFUDAN｜登录",
};

export default function LoginPage() {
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
              <span className="auth-hero__eyebrow">欢迎回来</span>
              <h1 className="auth-hero__title">回到你的校园 Agent 工作台，继续构建与连接。</h1>
              <p className="auth-hero__copy">
                登录后即可继续管理数字分身、执行路径匹配，并围绕 A2A 预沟通与真人引荐推进高质量社交。
              </p>
            </div>

            <AuthMascots mode="login" />
          </div>

          <div className="auth-formcol">
            <div className="auth-formcol__inner">
              <div className="mb-6 flex justify-end">
                <ThemeToggle />
              </div>
              <LoginForm />
            </div>
          </div>
        </div>
      </AuthSceneProvider>
    </div>
  );
}
