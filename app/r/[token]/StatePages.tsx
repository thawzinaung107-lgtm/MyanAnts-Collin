function StateWrapper({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '24px',
      background: '#FAFAF9'
    }}>
      <div style={{
        maxWidth: '480px',
        width: '100%',
        background: 'white',
        borderRadius: '12px',
        padding: '32px 24px',
        textAlign: 'center'
      }}>
        <div style={{ fontSize: '14px', color: '#6B7280', marginBottom: '4px' }}>
          မြန်အံ့ · Since 2017
        </div>
        <div style={{ borderTop: '1px solid #E5E7EB', margin: '12px 0 24px' }} />
        {children}
      </div>
    </div>
  )
}

export function AlreadySubmittedState() {
  return (
    <StateWrapper>
      <div style={{ fontSize: '48px', marginBottom: '16px' }}>✓</div>
      <h1 style={{ fontSize: '20px', marginBottom: '12px' }}>
        Feedback လက်ခံပြီးပြီ
      </h1>
      <p style={{ color: '#6B7280' }}>
        ဒီ booking အတွက် ကျွန်တော်တို့<br/>
        feedback ရရှိပြီးပါပြီ။<br/><br/>
        ကျေးဇူးတင်ပါတယ်ရှင့် 🙏
      </p>
    </StateWrapper>
  )
}

export function InvalidTokenState() {
  return (
    <StateWrapper>
      <div style={{ fontSize: '48px', marginBottom: '16px' }}>⚠</div>
      <h1 style={{ fontSize: '20px', marginBottom: '12px' }}>
        Link မှန်ကန်မှု မရှိပါ
      </h1>
      <p style={{ color: '#6B7280' }}>
        ဒီ link က မမှန်ကန်ဘူး သို့မဟုတ်<br/>
        expire ဖြစ်သွားပြီ ဖြစ်နိုင်ပါတယ်။<br/><br/>
        ဆက်သွယ်ရန်: 09-xxx xxx xxx
      </p>
    </StateWrapper>
  )
}

export function BookingNotCompleteState() {
  return (
    <StateWrapper>
      <div style={{ fontSize: '48px', marginBottom: '16px' }}>ℹ</div>
      <p style={{ color: '#6B7280' }}>
        Booking ပြီးဆုံးပြီးမှ feedback<br/>
        ပေးနိုင်ပါမည်။
      </p>
    </StateWrapper>
  )
}

export function SuccessState() {
  return (
    <StateWrapper>
      <div style={{ fontSize: '48px', marginBottom: '16px' }}>✓</div>
      <h1 style={{ fontSize: '20px', marginBottom: '12px' }}>
        ကျေးဇူးတင်ပါတယ်ရှင့်
      </h1>
      <p style={{ color: '#6B7280' }}>
        Feedback လက်ခံပြီးပါပြီ။<br/>
        မြန်အံ့ဝန်ဆောင်မှု ပိုကောင်း<br/>
        လာအောင် တိုးတက်ဖို့<br/>
        အရေးပါ အကြောင်းအရာဖြစ်ပါတယ်။
      </p>
    </StateWrapper>
  )
}
