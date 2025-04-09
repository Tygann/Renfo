//import UIKit
//
//class ViewController: UITableViewController {
//
//    override func viewDidLayoutSubviews() {
//        super.viewDidLayoutSubviews()
//
//        let accessoryView = ProfileButton(type: .system)
//        accessoryView.frame.size = CGSize(width: 34, height: 34)
//
//        let largeTitleView = navigationController?.navigationBar.subviews.first { subview in
//            return String(describing: type(of: subview)) == "_UINavigationBarLargeTitleView"
//        }
//
//        largeTitleView?.perform(Selector(("setAccessoryView:")), with: accessoryView)
//        largeTitleView?.perform(Selector(("setAlignAccessoryViewToTitleBaseline:")), with: nil)
//        largeTitleView?.perform(Selector(("updateContent")))
//    }
//}
//
//class ProfileButton: UIButton {
//
//    override init(frame: CGRect) {
//        super.init(frame: frame)
//        setImage(.profile.withRenderingMode(.alwaysOriginal), for: .normal)
//    }
//
//    required init?(coder: NSCoder) {
//        fatalError("init(coder:) has not been implemented")
//    }
//}
