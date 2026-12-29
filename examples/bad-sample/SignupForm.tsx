export function SignupForm() {
  return (
    <form className="signup">
      <h2>회원가입하고 혜택을 받아보세요</h2>
      <p className="lead">당신의 이메일로 간편하게 가입하세요 여러분을 환영합니다</p>
      <div className="row break-all">
        <input type="email" placeholder="당신의 이메일을 입력하세요" />
      </div>
      <button className="cta" style={{ width: 32, height: 32 }}>
        회원가입하세요
      </button>
    </form>
  );
}
