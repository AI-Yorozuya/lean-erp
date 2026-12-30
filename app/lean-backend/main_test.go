package main

import "testing"

func TestCookiesNeedHTTPSOnceADomainIsSet(t *testing.T) {
	for site, want := range map[string]bool{"erp.example.com": true, "": false, ":80": false} {
		if got := onHTTPS(site); got != want {
			t.Errorf("SITE_ADDRESS 是 %q 時，登入的 cookie 只走 https 要是 %v：%v", site, want, got)
		}
	}
}
