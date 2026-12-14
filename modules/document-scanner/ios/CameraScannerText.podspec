Pod::Spec.new do |s|
  s.name             = 'CameraScannerText'
  s.version          = '1.0.0'
  s.summary          = 'Text recognition and PDF export for Camera Scanner'
  s.description      = 'Recognizes text with Apple Vision and exports scan pages as PDFs.'
  s.homepage         = 'https://github.com/nduyhung99/camera-scanner'
  s.license          = { :type => 'UNLICENSED' }
  s.author           = 'Camera Scanner'
  s.platforms        = { :ios => '16.4' }
  s.swift_version    = '5.9'
  s.source           = { :git => 'https://github.com/nduyhung99/camera-scanner.git' }
  s.source_files     = '**/*.swift'
  s.static_framework = true
  s.frameworks       = 'Vision', 'ImageIO', 'CoreText', 'UIKit'
  s.dependency 'ExpoModulesCore'
end
