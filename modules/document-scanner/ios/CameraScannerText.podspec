Pod::Spec.new do |s|
  s.name             = 'CameraScannerText'
  s.version          = '1.0.0'
  s.summary          = 'On-device text recognition for Camera Scanner'
  s.description      = 'Recognizes text in saved scan pages with Apple Vision.'
  s.homepage         = 'https://github.com/nduyhung99/camera-scanner'
  s.license          = { :type => 'UNLICENSED' }
  s.author           = 'Camera Scanner'
  s.platforms        = { :ios => '16.4' }
  s.swift_version    = '5.9'
  s.source           = { :git => 'https://github.com/nduyhung99/camera-scanner.git' }
  s.source_files     = '**/*.swift'
  s.static_framework = true
  s.frameworks       = 'Vision', 'ImageIO'
  s.dependency 'ExpoModulesCore'
end
